package org.totschnig.myexpenses.provider

import org.totschnig.myexpenses.provider.DatabaseConstants.WHERE_NOT_SPLIT
import org.totschnig.myexpenses.provider.DatabaseConstants.WHERE_NOT_SPLIT_PART

/**
 * Determines how split transactions are represented when transactions are aggregated into
 * income / expenses / transfers.
 *
 * A split transaction is stored as a parent row (pseudo category [SPLIT_CATID], amount is the total)
 * plus one row per part (parent_id set, amount and category of the part).
 */
enum class SplitStrategy {
    /** Legacy behaviour: aggregate the parts, the parent row is ignored. */
    PARTS,

    /** Aggregate the parent row once with its total. */
    TOTAL,

    /**
     * Aggregate the parts, but count a split with its parent total when every part satisfies the
     * query's filter. Used by budgets: the category of a split lives on the parts, so the parent
     * row cannot match a category criterion and [TOTAL] would make a split vanish, while plain
     * [PARTS] counts a split with mixed sign parts (e.g. a refund) at its gross parts instead of
     * the total the rest of the app shows. A split spanning the filter boundary keeps per part
     * attribution. Implemented in [transactionSumQuery], which needs the selection to decide which
     * splits match as a whole.
     */
    TOTAL_IF_ALL_PARTS_MATCH;

    /**
     * Restricts the rows that take part in an income / expenses / transfers aggregation.
     */
    val rowClause: String
        get() = when (this) {
            PARTS -> WHERE_NOT_SPLIT

            TOTAL -> WHERE_NOT_SPLIT_PART

            // No standalone clause: [transactionSumQuery] builds the hybrid clause from the
            // selection. Row group queries fall back to the parts behaviour.
            TOTAL_IF_ALL_PARTS_MATCH -> WHERE_NOT_SPLIT
        }
}
