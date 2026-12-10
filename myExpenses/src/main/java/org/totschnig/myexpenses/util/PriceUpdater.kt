package org.totschnig.myexpenses.util

import android.content.ContentResolver
import android.content.Context
import androidx.core.os.BundleCompat
import java.time.LocalDate
import org.totschnig.myexpenses.preference.PrefHandler
import org.totschnig.myexpenses.preference.PrefHandler.Companion.AUTOMATIC_EXCHANGE_RATE_DOWNLOAD_PREF_KEY_PREFIX
import org.totschnig.myexpenses.preference.PrefHandler.Companion.SERVICE_DEACTIVATED
import org.totschnig.myexpenses.provider.KEY_COMMODITY
import org.totschnig.myexpenses.provider.KEY_CURRENCY
import org.totschnig.myexpenses.provider.KEY_DATE
import org.totschnig.myexpenses.provider.KEY_MAX_VALUE
import org.totschnig.myexpenses.provider.TransactionProvider
import org.totschnig.myexpenses.retrofit.ExchangeRateApi

/**
 * Fetches the latest price of every pair the data screen knows about, with the sources that are
 * already configured. A pair without any price gets its history from the oldest transaction of
 * its commodity in a single time-series request, when its source provides one.
 */
class PriceUpdater(
    private val contentResolver: ContentResolver,
    private val prefHandler: PrefHandler,
    private val exchangeRateHandler: ExchangeRateHandler,
    private val context: Context
) {

    /**
     * One pair failing must not abort the others, and a broken query must still produce a summary
     * for the snackbar, so generic exceptions are caught here on purpose.
     */
    @Suppress("TooGenericExceptionCaught")
    suspend fun update(): PriceUpdateSummary = try {
        val today = LocalDate.now()
        val priced = loadPricedPairs()
        val configuredSources = ExchangeRateApi.configuredSources(prefHandler)
        val outcomes: List<PriceUpdateOutcome> =
            buildPriceUpdateUniverse(loadUsedPairs(), priced).map { pair ->
                val source = resolveSource(pair.commodity, configuredSources)
                    ?: return@map PriceUpdateOutcome.WithoutSource
                try {
                    loadPrice(pair, source, today, backfill = pair !in priced)
                    PriceUpdateOutcome.Updated
                } catch (e: Exception) {
                    PriceUpdateOutcome.Failed(
                        e.transformForUser(context, pair.commodity, pair.base).safeMessage
                    )
                }
            }
        outcomes.summarize()
    } catch (e: Exception) {
        PriceUpdateSummary(updated = 0, withoutSource = 0, failed = 1, firstError = e.safeMessage)
    }

    private suspend fun loadPrice(
        pair: PricePair,
        source: ExchangeRateApi,
        today: LocalDate,
        backfill: Boolean
    ) {
        val from = pair
            .takeIf { backfill && source.hasTimeSeriesRequest }
            ?.let { oldestTransactionDate(it) }
        if (from != null && from < today) {
            exchangeRateHandler.loadTimeSeries(
                source,
                from,
                today,
                emptySet(),
                pair.commodity,
                pair.base
            )
        } else {
            exchangeRateHandler.loadFromNetwork(source, today, pair.commodity, pair.base)
        }
    }

    /**
     * The per commodity choice of the automatic download wins when it is configured and enabled;
     * otherwise the first relevant source is used. A commodity that is switched off is skipped.
     */
    private fun resolveSource(
        commodity: String,
        configuredSources: Set<ExchangeRateApi>
    ): ExchangeRateApi? {
        val preference = prefHandler.getString(
            AUTOMATIC_EXCHANGE_RATE_DOWNLOAD_PREF_KEY_PREFIX + commodity
        )
        if (preference == SERVICE_DEACTIVATED) return null
        return preference
            ?.let { runCatching { ExchangeRateApi.getByName(it) }.getOrNull() }
            ?.takeIf { configuredSources.contains(it) }
            ?: exchangeRateHandler.relevantSources(commodity).firstOrNull()
    }

    private fun loadPricedPairs(): Set<PricePair> = contentResolver.query(
        TransactionProvider.PRICES_URI,
        arrayOf(KEY_COMMODITY, KEY_CURRENCY),
        null,
        null,
        null
    )?.use { cursor ->
        buildSet {
            while (cursor.moveToNext()) {
                add(PricePair(cursor.getString(0), cursor.getString(1)))
            }
        }
    } ?: emptySet()

    /**
     * The columns of this query are not exposed by name, they are read by position like the
     * currencies view model does.
     */
    private fun loadUsedPairs(): List<PricePair> = contentResolver.query(
        TransactionProvider.DYNAMIC_CURRENCIES_URI,
        null,
        null,
        null,
        null
    )?.use { cursor ->
        buildList {
            while (cursor.moveToNext()) {
                add(PricePair(cursor.getString(0), cursor.getString(1)))
            }
        }
    } ?: emptyList()

    /**
     * The provider reports the oldest transaction of the commodity along with the prices, which
     * limits the historical download, like in PriceHistoryViewModel.
     */
    private fun oldestTransactionDate(pair: PricePair): LocalDate? = contentResolver.query(
        TransactionProvider.PRICES_URI.buildUpon()
            .appendQueryParameter(KEY_COMMODITY, pair.commodity)
            .appendQueryParameter(KEY_CURRENCY, pair.base)
            .build(),
        arrayOf(KEY_DATE),
        null,
        null,
        null
    )?.use { cursor ->
        BundleCompat.getSerializable(cursor.extras, KEY_MAX_VALUE, LocalDate::class.java)
    }
}
