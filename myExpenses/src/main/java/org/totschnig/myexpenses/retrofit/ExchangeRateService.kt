package org.totschnig.myexpenses.retrofit

import okhttp3.ResponseBody
import org.totschnig.myexpenses.R
import org.totschnig.myexpenses.preference.PrefHandler
import org.totschnig.myexpenses.preference.PrefKey
import retrofit2.HttpException
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private const val TWELVE_DATA_MIN_INTERVAL_MILLIS = 7_500L
private const val TWELVE_DATA_RETRY_MILLIS = 60_000L
private const val MILLIS_PER_SECOND = 1_000L
private const val NANOS_PER_MILLI = 1_000_000L
private const val HTTP_TOO_MANY_REQUESTS = 429
private val ISIN_PATTERN = Regex("^[A-Z]{2}[A-Z0-9]{9}[0-9]$")

sealed class ExchangeRateSource(val name: String) {
    object User : ExchangeRateSource("user")
    object Calculation : ExchangeRateSource("calculation")
    object Import: ExchangeRateSource("import")

    companion object {
        val values
            get() = arrayOf(
                ExchangeRateApi.Frankfurter,
                ExchangeRateApi.OpenExchangeRates,
                ExchangeRateApi.CoinApi,
                User,
                Calculation,
                Import
            )

        fun getByName(name: String) = values.first { it.name == name }
    }
}

sealed class ExchangeRateApi(val id: Int, name: String, val host: String) :
    ExchangeRateSource(name) {

    open val limitToOneRequestPerDay: Boolean = false

    open val hasTimeSeriesRequest: Boolean = true

    fun convertError(e: HttpException) = e.response()?.errorBody()?.let { body ->
        extractError(body)?.let { IOException(it) }
    } ?: e

    protected fun extractJsonError(body: ResponseBody, key: String): String? = try {
        val content = body.string()
        try {
            Json.parseToJsonElement(content).jsonObject[key]?.jsonPrimitive?.content ?: content
        } catch (_: Exception) {
            content.takeIf { it.isNotEmpty() }
        }
    } catch (_: Exception) {
        null
    }

    abstract fun extractError(body: ResponseBody): String?

    open fun isSupported(vararg currency: String) = true

    companion object {

        fun getById(id: Int) = values.find { it.id == id }
        fun getByName(name: String) = values.first { it.name == name }

        val values
            get() = arrayOf(Frankfurter, OpenExchangeRates, CoinApi, TwelveData)

        fun configuredSources(prefHandler: PrefHandler) =
            configuredSources(prefHandler.getStringSet(PrefKey.EXCHANGE_RATE_PROVIDER))

        fun configuredSources(preferenceValue: Set<String>?): Set<ExchangeRateApi> =
            if (preferenceValue?.isEmpty() == true) emptySet() else
                preferenceValue?.let { configured ->
                    values.filter { configured.contains(it.name) }
                }
                    ?.takeIf { it.isNotEmpty() }
                    ?.toSet()
                    ?: setOf(Frankfurter)
    }

    data object Frankfurter :
        ExchangeRateApi(R.id.FRANKFURTER_ID, "FRANKFURTER", "api.frankfurter.dev") {

        override val limitToOneRequestPerDay = true

        override fun isSupported(vararg currency: String): Boolean {
            return SUPPORTED_CURRENCIES.containsAll(currency.toList())
        }

        val SUPPORTED_CURRENCIES = listOf(
            "AUD",
            "BGN",
            "BRL",
            "CAD",
            "CHF",
            "CNY",
            "CZK",
            "DKK",
            "EUR",
            "GBP",
            "HKD",
            "HUF",
            "IDR",
            "ILS",
            "INR",
            "ISK",
            "JPY",
            "KRW",
            "MXN",
            "MYR",
            "NOK",
            "NZD",
            "PHP",
            "PLN",
            "RON",
            "SEK",
            "SGD",
            "THB",
            "TRY",
            "USD",
            "ZAR"
        )

        override fun extractError(body: ResponseBody): String? = extractJsonError(body, "message")

    }

    sealed class SourceWithApiKey(
        id: Int,
        name: String,
        host: String,
        val prefKey: PrefKey,
    ) : ExchangeRateApi(id, name, host) {
        fun getApiKey(prefHandler: PrefHandler) = prefHandler.getString(prefKey)
            ?.takeIf { it.isNotEmpty() }
        fun requireApiKey(prefHandler: PrefHandler): String =
            getApiKey(prefHandler) ?: throw MissingApiKeyException(this)
    }

    data object OpenExchangeRates : SourceWithApiKey(
        prefKey = PrefKey.OPEN_EXCHANGE_RATES_APP_ID,
        host = "openexchangerates.org",
        id = R.id.OPENEXCHANGERATES_ID,
        name = "OPENEXCHANGERATES"
    ) {
        override val hasTimeSeriesRequest = false
        override fun extractError(body: ResponseBody): String? = extractJsonError(body, "description")
    }

    data object CoinApi : SourceWithApiKey(
        prefKey = PrefKey.COIN_API_API_KEY,
        host = "coinapi.io",
        id = R.id.COIN_API_ID,
        name = "COIN_API"
    ) {
        override fun extractError(body: ResponseBody): String? = extractJsonError(body, "error")
    }

    data object TwelveData : SourceWithApiKey(
        prefKey = PrefKey.TWELVE_DATA_API_KEY,
        host = "twelvedata.com",
        id = R.id.TWELVE_DATA_ID,
        name = "TWELVEDATA"
    ) {
        override fun extractError(body: ResponseBody): String? = extractJsonError(body, "message")
    }
}

class MissingApiKeyException(val source: ExchangeRateApi.SourceWithApiKey) :
    java.lang.IllegalStateException("${source.prefKey.name} not configured")

/**
 * Coalesces the exchange rate providers; the per provider branches and their conversion helpers
 * live together on purpose, so the function count is higher than the default threshold.
 */
@Suppress("TooManyFunctions")
class ExchangeRateService(
    private val frankfurter: Frankfurter,
    private val openExchangeRates: OpenExchangeRates,
    private val coinApi: CoinApi,
    private val twelveData: TwelveData,
    private val twelveDataIntervalMillis: Long = TWELVE_DATA_MIN_INTERVAL_MILLIS
) {

    private val twelveDataMutex = Mutex()
    private var lastTwelveDataCallNanos = 0L

    /**
     * Load the values of 1 unit of each symbol expressed in base
     */
    suspend fun getLatest(
        source: ExchangeRateApi,
        apiKey: String?,
        base: String,
        symbols: List<String>,
    ): Pair<LocalDate, List<Double>> = try {
        if (!source.isSupported(base, *symbols.toTypedArray())) {
            throw UnsupportedOperationException()
        }
        val symbolsArg = symbols.joinToString(",")
        when (source) {
            ExchangeRateApi.Frankfurter -> {
                val result = frankfurter.getLatest(symbolsArg, base)
                result.date to symbols.map { symbol ->
                    1.0 / (result.rates[symbol]
                        ?: throw IOException("Unable to retrieve data for $symbol"))
                }
            }

            ExchangeRateApi.CoinApi -> {
                requireNotNull(apiKey)
                val resultList = coinApi.getAllCurrent(base, symbolsArg, apiKey).rates
                LocalDate.now() to symbols.map { symbol ->
                    val result = resultList.find { it.asset_id_quote == symbol }
                        ?: throw IOException("Unable to retrieve data for $symbol")
                    //We ignore the time returned as part of the response, since it might relate to a different
                    //day then the requested one (due to time zone difference)
                    result.rate
                }
            }

            ExchangeRateApi.OpenExchangeRates -> {
                requireNotNull(apiKey)
                val result =
                    openExchangeRates.getLatest("$symbolsArg,$base", apiKey)
                val baseRate =
                    result.rates[base] ?: throw IOException("Unable to retrieve data")
                LocalDate.now() to symbols.map { symbol ->
                    //We ignore the time returned as part of the response, since it might relate to a different
                    //day then the requested one (due to time zone difference)
                    baseRate / (result.rates[symbol]
                        ?: throw IOException("Unable to retrieve data $symbol"))
                }
            }

            ExchangeRateApi.TwelveData -> throw UnsupportedOperationException()
        }
    } catch (e: HttpException) {
        throw source.convertError(e)
    }

    /**
     * Load the value of 1 unit of base currency expressed in symbol
     */
    suspend fun getRate(
        source: ExchangeRateApi,
        apiKey: String?,
        date: LocalDate,
        base: String,
        symbol: String,
    ): Pair<LocalDate, Double> = try {
        if (!source.isSupported(symbol, base)) {
            throw UnsupportedOperationException()
        }
        val today = LocalDate.now()
        when (source) {
            ExchangeRateApi.Frankfurter -> {
                val result = (if (date < today) {
                    frankfurter.getHistorical(date, symbol, base)
                } else {
                    frankfurter.getLatest(symbol, base)
                })
                //Frankfurter only returns values for business days, e.g. when we request a rate for
                //Saturday or Sunday, it will return the previous Friday, we want to store the result
                //for this actual date, so that user is aware of the nature of the result
                result.date to (result.rates[symbol]
                    ?: throw IOException("Unable to retrieve data for $symbol"))
            }

            ExchangeRateApi.OpenExchangeRates -> {
                requireNotNull(apiKey)
                val result = (if (date < today) {
                    openExchangeRates.getHistorical(date, "$symbol,$base", apiKey)
                } else {
                    openExchangeRates.getLatest("$symbol,$base", apiKey)
                })
                val otherRate = result.rates[symbol]
                val baseRate = result.rates[base]
                if (otherRate != null && baseRate != null) {
                    //We ignore the time returned as part of the response, since it might relate to a different
                    //day then the requested one (due to time zone difference)
                    date to otherRate / baseRate
                } else throw IOException("Unable to retrieve data for $symbol")
            }

            ExchangeRateApi.CoinApi -> {
                requireNotNull(apiKey)
                val call = coinApi.getExchangeRate(base, symbol, date.takeIf { it < today }, apiKey)
                val result = call
                //We ignore the time returned as part of the response, since it might relate to a different
                //day then the requested one
                date to result.rate
            }

            ExchangeRateApi.TwelveData -> {
                requireNotNull(apiKey)
                twelveDataRate(apiKey, date, today, base, symbol)
            }
        }
    } catch (e: HttpException) {
        throw source.convertError(e)
    }

    /**
     * Load the value of 1 unit of base currency expressed in symbol for each date in the range
     */
    suspend fun getTimeSeries(
        source: ExchangeRateApi,
        apiKey: String?,
        start: LocalDate,
        end: LocalDate,
        base: String,
        symbol: String,
        except: Collection<LocalDate> = emptySet(),
    ): Pair<List<Pair<LocalDate, Double>>, Exception?> = try {
        require(start <= end)
        if (!source.isSupported(symbol, base)) {
            throw UnsupportedOperationException()
        }
        when (source) {
            ExchangeRateApi.Frankfurter -> {
                val result: Frankfurter.TimeSeriesResult = frankfurter.getTimeSeries(start, end, symbol, base)
                result.rates.map { (date, rates) ->
                    date to (rates[symbol]
                        ?: throw IOException("Unable to retrieve data for $symbol")
                    )
                } to null
            }

            ExchangeRateApi.OpenExchangeRates -> {
                requireNotNull(apiKey)

                val result = mutableMapOf<LocalDate, Double>()
                var exception: Exception? = null
                getDatesBetween(start, end, except).forEach { date ->
                    try {
                        result += getRate(source, apiKey, date, base, symbol)
                    } catch (e: Exception) {
                        exception = e
                        return@forEach
                    }
                }
                result.toList() to exception
            }

            ExchangeRateApi.CoinApi -> {
                requireNotNull(apiKey)
                val timeStart = "${start}T00:00:00"
                val timeEnd = "${end}T23:59:59"
                coinApi.getHistory(base, symbol, timeStart, timeEnd, apiKey).map { (date, rate) ->
                    date.toLocalDate() to rate
                } to null
            }

            ExchangeRateApi.TwelveData ->
                twelveDataTimeSeries(apiKey, start, end, base, symbol) to null
        }
    } catch (e: HttpException) {
        throw source.convertError(e)
    }

    private suspend fun twelveDataRate(
        apiKey: String,
        date: LocalDate,
        today: LocalDate,
        base: String,
        symbol: String
    ): Pair<LocalDate, Double> {
        val result = withTwelveDataSlot {
            twelveData.getEod(
                isin = base.takeIf(::isIsin),
                symbol = base.takeIf { !isIsin(it) },
                date = date.takeIf { it < today },
                apiKey = apiKey
            )
        }
        val close = result.close?.toDoubleOrNull()
            ?: throw twelveDataFailure(base, result.message)
        val quoteCurrency = result.currency ?: symbol
        val providerDate = result.datetime ?: date
        val value = if (quoteCurrency == symbol) {
            close
        } else {
            close * frankfurterRate(providerDate, quoteCurrency, symbol)
        }
        return providerDate to value
    }

    private fun twelveDataFailure(base: String, message: String?) =
        IOException(message ?: "Unable to retrieve data for $base")

    private suspend fun twelveDataTimeSeries(
        apiKey: String?,
        start: LocalDate,
        end: LocalDate,
        base: String,
        symbol: String
    ): List<Pair<LocalDate, Double>> {
        requireNotNull(apiKey)
        val result = withTwelveDataSlot {
            twelveData.getTimeSeries(
                isin = base.takeIf(::isIsin),
                symbol = base.takeIf { !isIsin(it) },
                interval = "1day",
                startDate = start,
                endDate = end,
                apiKey = apiKey
            )
        }
        val values = result.values.orEmpty()
        if (result.status == "error" || values.isEmpty()) {
            throw twelveDataFailure(base, result.message)
        }
        val series = values.mapNotNull { value ->
            val valueDate = value.datetime
            val close = value.close?.toDoubleOrNull()
            if (valueDate == null || close == null) null else valueDate to close
        }
        if (series.size != values.size) {
            throw twelveDataFailure(base, result.message)
        }
        val quoteCurrency = result.meta?.currency ?: symbol
        val rates = if (quoteCurrency == symbol) {
            emptyMap()
        } else {
            frankfurterSeries(start, end, quoteCurrency, symbol)
        }
        return series.map { (valueDate, close) ->
            valueDate to if (quoteCurrency == symbol) {
                close
            } else {
                close * rateForDate(rates, valueDate, quoteCurrency, symbol)
            }
        }.sortedBy { it.first }
    }

    /**
     * Twelve Data allows a limited number of credits per minute on the free plan, so calls are
     * spaced; a 429 is retried once after the delay it asks for.
     */
    private suspend fun <T> withTwelveDataSlot(block: suspend () -> T): T =
        twelveDataMutex.withLock {
            val elapsed = (System.nanoTime() - lastTwelveDataCallNanos) / NANOS_PER_MILLI
            val wait = twelveDataIntervalMillis - elapsed
            if (wait > 0) delay(wait)
            try {
                retryOnTooManyRequests(block)
            } finally {
                lastTwelveDataCallNanos = System.nanoTime()
            }
        }

    private suspend fun <T> retryOnTooManyRequests(block: suspend () -> T): T = try {
        block()
    } catch (e: HttpException) {
        if (e.code() != HTTP_TOO_MANY_REQUESTS) throw e
        delay(retryAfterMillis(e) ?: TWELVE_DATA_RETRY_MILLIS)
        block()
    }

    private fun retryAfterMillis(e: HttpException): Long? = e.response()
        ?.headers()
        ?.get("Retry-After")
        ?.toLongOrNull()
        ?.times(MILLIS_PER_SECOND)

    /**
     * Value of one unit of [base] expressed in [symbol], from the ECB rates.
     */
    private suspend fun frankfurterRate(
        date: LocalDate,
        base: String,
        symbol: String
    ): Double = try {
        val result = if (date < LocalDate.now()) {
            frankfurter.getHistorical(date, symbol, base)
        } else {
            frankfurter.getLatest(symbol, base)
        }
        result.rates[symbol] ?: throw IOException("Unable to convert $base to $symbol")
    } catch (e: HttpException) {
        throw IOException("Unable to convert $base to $symbol", e)
    }

    private suspend fun frankfurterSeries(
        start: LocalDate,
        end: LocalDate,
        base: String,
        symbol: String
    ): Map<LocalDate, Double> = try {
        frankfurter.getTimeSeries(start, end, symbol, base).rates.mapValues { (_, rates) ->
            rates[symbol] ?: throw IOException("Unable to convert $base to $symbol")
        }
    } catch (e: HttpException) {
        throw IOException("Unable to convert $base to $symbol", e)
    }

    /**
     * Rate of [date], or of the closest earlier day when the ECB did not publish (holidays).
     */
    private fun rateForDate(
        rates: Map<LocalDate, Double>,
        date: LocalDate,
        base: String,
        symbol: String
    ): Double = rates[date]
        ?: rates.keys.filter { it < date }.maxOrNull()?.let { rates.getValue(it) }
        ?: throw IOException("Unable to convert $base to $symbol for $date")
}

private fun isIsin(code: String) = ISIN_PATTERN.matches(code)

// Helper function to get all dates in a range (inclusive)
fun getDatesBetween(startDate: LocalDate, endDate: LocalDate, except: Collection<LocalDate>): List<LocalDate> {
    val dates = mutableListOf<LocalDate>()
    var currentDate = startDate
    while (!currentDate.isAfter(endDate)) {
        if (currentDate !in except) {
            dates.add(currentDate)
        }
        currentDate = currentDate.plusDays(1)
    }
    return dates
}