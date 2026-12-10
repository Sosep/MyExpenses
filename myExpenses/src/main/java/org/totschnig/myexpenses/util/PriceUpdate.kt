package org.totschnig.myexpenses.util

/**
 * Value of one unit of [commodity] expressed in [base]: the pair whose price history is maintained.
 */
data class PricePair(val commodity: String, val base: String)

sealed interface PriceUpdateOutcome {
    data object Updated : PriceUpdateOutcome
    data object WithoutSource : PriceUpdateOutcome
    data class Failed(val message: String?) : PriceUpdateOutcome
}

data class PriceUpdateSummary(
    val updated: Int,
    val withoutSource: Int,
    val failed: Int,
    val firstError: String?
)

fun List<PriceUpdateOutcome>.summarize(): PriceUpdateSummary = PriceUpdateSummary(
    updated = count { it is PriceUpdateOutcome.Updated },
    withoutSource = count { it is PriceUpdateOutcome.WithoutSource },
    failed = count { it is PriceUpdateOutcome.Failed },
    firstError = filterIsInstance<PriceUpdateOutcome.Failed>().firstNotNullOfOrNull { it.message }
)

/**
 * The pairs to update are the ones the data screen lists plus the ones that already have a price
 * stored, so that a price introduced for an asset that is not part of a dynamic account is
 * refreshed too.
 */
fun buildPriceUpdateUniverse(
    listed: Collection<PricePair>,
    priced: Collection<PricePair>
): List<PricePair> = (listed + priced).distinct()
