package org.totschnig.myexpenses.util

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class PriceUpdateTest {

    @Test
    fun summarizeCountsEveryOutcomeAndKeepsTheFirstError() {
        val summary = listOf(
            PriceUpdateOutcome.Updated,
            PriceUpdateOutcome.WithoutSource,
            PriceUpdateOutcome.Failed("missing api key"),
            PriceUpdateOutcome.Updated,
            PriceUpdateOutcome.Failed("network")
        ).summarize()

        assertThat(summary.updated).isEqualTo(2)
        assertThat(summary.withoutSource).isEqualTo(1)
        assertThat(summary.failed).isEqualTo(2)
        assertThat(summary.firstError).isEqualTo("missing api key")
    }

    @Test
    fun summarizeIgnoresFailuresWithoutMessage() {
        val summary = listOf(
            PriceUpdateOutcome.Failed(null),
            PriceUpdateOutcome.Failed("boom")
        ).summarize()

        assertThat(summary.failed).isEqualTo(2)
        assertThat(summary.firstError).isEqualTo("boom")
    }

    @Test
    fun summarizeOfEmptyRunIsEmpty() {
        val summary = emptyList<PriceUpdateOutcome>().summarize()

        assertThat(summary.updated).isEqualTo(0)
        assertThat(summary.withoutSource).isEqualTo(0)
        assertThat(summary.failed).isEqualTo(0)
        assertThat(summary.firstError).isNull()
    }

    @Test
    fun universeMergesListedAndPricedPairsWithoutDuplicates() {
        val listed = listOf(PricePair("USD", "EUR"), PricePair("BTC", "EUR"))
        val priced = listOf(PricePair("USD", "EUR"), PricePair("IWDA", "EUR"))

        assertThat(buildPriceUpdateUniverse(listed, priced)).containsExactly(
            PricePair("USD", "EUR"),
            PricePair("BTC", "EUR"),
            PricePair("IWDA", "EUR")
        ).inOrder()
    }

    @Test
    fun universeKeepsPairsThatAreOnlyPriced() {
        assertThat(
            buildPriceUpdateUniverse(
                listed = emptyList(),
                priced = listOf(PricePair("GOLD", "EUR"))
            )
        ).containsExactly(PricePair("GOLD", "EUR"))
    }
}
