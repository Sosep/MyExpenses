package org.totschnig.myexpenses.retrofit

import com.google.common.truth.Truth.assertThat
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.mockito.Mockito.mock

class TwelveDataPricingTest {

    private val frankfurter = FakeFrankfurter()
    private val twelveData = FakeTwelveData()
    private val service = ExchangeRateService(
        frankfurter = frankfurter,
        openExchangeRates = mock(OpenExchangeRates::class.java),
        coinApi = mock(CoinApi::class.java),
        twelveData = twelveData,
        twelveDataIntervalMillis = 0
    )

    private val date = LocalDate.of(2024, 1, 2)
    private val laterDate = LocalDate.of(2024, 1, 3)

    @Test
    fun isinIsSentAsIsin() = runBlocking {
        twelveData.eod = eod(currency = "EUR")

        service.getRate(ExchangeRateApi.TwelveData, API_KEY, date, ISIN, BASE)

        assertThat(twelveData.lastIsin).isEqualTo(ISIN)
        assertThat(twelveData.lastSymbol).isNull()
    }

    @Test
    fun tickerIsSentAsSymbol() = runBlocking {
        twelveData.eod = eod(currency = "EUR")

        service.getRate(ExchangeRateApi.TwelveData, API_KEY, date, "IWDA", BASE)

        assertThat(twelveData.lastSymbol).isEqualTo("IWDA")
        assertThat(twelveData.lastIsin).isNull()
    }

    @Test
    fun rateIsKeptWhenQuotedInTheBaseCurrency() = runBlocking {
        twelveData.eod = eod(currency = BASE, close = "10.5")

        val (providerDate, value) =
            service.getRate(ExchangeRateApi.TwelveData, API_KEY, date, ISIN, BASE)

        assertThat(providerDate).isEqualTo(date)
        assertThat(value).isWithin(1e-9).of(10.5)
        assertThat(frankfurter.lastBase).isNull()
    }

    @Test
    fun rateIsConvertedWhenQuotedInAnotherCurrency() = runBlocking {
        twelveData.eod = eod(currency = "USD", close = "100")
        frankfurter.rate = 0.9

        val (_, value) = service.getRate(ExchangeRateApi.TwelveData, API_KEY, date, ISIN, BASE)

        assertThat(value).isWithin(1e-9).of(90.0)
        assertThat(frankfurter.lastBase).isEqualTo("USD")
        assertThat(frankfurter.lastSymbols).isEqualTo(BASE)
    }

    @Test
    fun errorStatusIsReportedAsIoException() {
        twelveData.eod = TwelveData.EodResult(status = "error", message = "bad symbol")

        val exception = runCatching {
            runBlocking { service.getRate(ExchangeRateApi.TwelveData, API_KEY, date, ISIN, BASE) }
        }.exceptionOrNull()

        assertThat(exception).isInstanceOf(IOException::class.java)
        assertThat(exception?.message).isEqualTo("bad symbol")
    }

    @Test
    fun seriesIsConvertedDayByDay() = runBlocking {
        twelveData.timeSeries = series("USD", date to "100", laterDate to "110")
        frankfurter.series = mapOf(
            date to mapOf(BASE to 0.9),
            laterDate to mapOf(BASE to 0.8)
        )

        val (values, _) = service.getTimeSeries(
            source = ExchangeRateApi.TwelveData,
            apiKey = API_KEY,
            start = date,
            end = laterDate,
            base = ISIN,
            symbol = BASE
        )

        assertThat(values).containsExactly(date to 90.0, laterDate to 88.0).inOrder()
    }

    @Test
    fun missingRateCarriesThePreviousDayForward() = runBlocking {
        val thirdDate = LocalDate.of(2024, 1, 4)
        twelveData.timeSeries = series("USD", date to "100", thirdDate to "110")
        frankfurter.series = mapOf(date to mapOf(BASE to 0.9))

        val (values, _) = service.getTimeSeries(
            source = ExchangeRateApi.TwelveData,
            apiKey = API_KEY,
            start = date,
            end = thirdDate,
            base = ISIN,
            symbol = BASE
        )

        assertThat(values).containsExactly(date to 90.0, thirdDate to 99.0).inOrder()
    }

    @Test
    fun seriesWithoutAnyRateFails() {
        twelveData.timeSeries = series("USD", laterDate to "110")
        frankfurter.series = emptyMap()

        val exception = runCatching {
            runBlocking {
                service.getTimeSeries(
                    source = ExchangeRateApi.TwelveData,
                    apiKey = API_KEY,
                    start = laterDate,
                    end = laterDate,
                    base = ISIN,
                    symbol = BASE
                )
            }
        }.exceptionOrNull()

        assertThat(exception).isInstanceOf(IOException::class.java)
    }

    @Test
    fun seriesInTheBaseCurrencyIsNotConverted() = runBlocking {
        twelveData.timeSeries = series(BASE, date to "100")
        frankfurter.series = emptyMap()

        val (values, _) = service.getTimeSeries(
            source = ExchangeRateApi.TwelveData,
            apiKey = API_KEY,
            start = date,
            end = date,
            base = ISIN,
            symbol = BASE
        )

        assertThat(values).containsExactly(date to 100.0)
        assertThat(frankfurter.lastBase).isNull()
    }

    private fun eod(currency: String, close: String = "10.5") = TwelveData.EodResult(
        symbol = ISIN,
        currency = currency,
        datetime = date,
        close = close,
        status = "ok"
    )

    private fun series(currency: String, vararg points: Pair<LocalDate, String>) =
        TwelveData.TimeSeriesResult(
            meta = TwelveData.TimeSeriesResult.Meta(currency = currency),
            values = points.map { (valueDate, close) ->
                TwelveData.TimeSeriesResult.Value(datetime = valueDate, close = close)
            },
            status = "ok"
        )

    private class FakeTwelveData : TwelveData {
        var eod = TwelveData.EodResult()
        var timeSeries = TwelveData.TimeSeriesResult()
        var lastIsin: String? = null
        var lastSymbol: String? = null

        override suspend fun getEod(
            isin: String?,
            symbol: String?,
            date: LocalDate?,
            apiKey: String
        ): TwelveData.EodResult {
            lastIsin = isin
            lastSymbol = symbol
            return eod
        }

        override suspend fun getTimeSeries(
            isin: String?,
            symbol: String?,
            interval: String,
            startDate: LocalDate,
            endDate: LocalDate,
            apiKey: String
        ): TwelveData.TimeSeriesResult {
            lastIsin = isin
            lastSymbol = symbol
            return timeSeries
        }
    }

    private class FakeFrankfurter : Frankfurter {
        var rate: Double? = null
        var series: Map<LocalDate, Map<String, Double>> = emptyMap()
        var lastBase: String? = null
        var lastSymbols: String? = null

        override suspend fun getLatest(symbols: String, base: String): Frankfurter.Result {
            lastSymbols = symbols
            lastBase = base
            return Frankfurter.Result(LocalDate.now(), mapOf(symbols to requireRate()))
        }

        override suspend fun getHistorical(
            date: LocalDate,
            symbols: String,
            base: String
        ): Frankfurter.Result {
            lastSymbols = symbols
            lastBase = base
            return Frankfurter.Result(date, mapOf(symbols to requireRate()))
        }

        override suspend fun getTimeSeries(
            startDate: LocalDate,
            endDate: LocalDate,
            symbols: String,
            base: String
        ): Frankfurter.TimeSeriesResult {
            lastSymbols = symbols
            lastBase = base
            return Frankfurter.TimeSeriesResult(series)
        }

        private fun requireRate() = rate ?: error("The test did not provide a rate")
    }

    private companion object {
        const val API_KEY = "key"
        const val ISIN = "IE00BD0NCM55"
        const val BASE = "EUR"
    }
}
