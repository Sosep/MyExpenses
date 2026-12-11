package org.totschnig.myexpenses.retrofit

import androidx.annotation.Keep
import java.time.LocalDate
import retrofit2.http.GET
import retrofit2.http.Query

interface TwelveData {

    /**
     * End of day price of one instrument, looked up by ISIN or symbol. One API credit.
     */
    @GET("eod")
    suspend fun getEod(
        @Query("isin") isin: String?,
        @Query("symbol") symbol: String?,
        @Query("date") date: LocalDate?,
        @Query("apikey") apiKey: String
    ): EodResult

    /**
     * Daily series of one instrument. One API credit per symbol.
     */
    @GET("time_series")
    suspend fun getTimeSeries(
        @Query("isin") isin: String?,
        @Query("symbol") symbol: String?,
        @Query("interval") interval: String,
        @Query("start_date") startDate: LocalDate,
        @Query("end_date") endDate: LocalDate,
        @Query("apikey") apiKey: String
    ): TimeSeriesResult

    /**
     * Errors are reported with status "error" and a message, sometimes with HTTP 200, so the
     * fields are optional.
     */
    @Keep
    data class EodResult(
        val symbol: String? = null,
        val currency: String? = null,
        val datetime: LocalDate? = null,
        val close: String? = null,
        val status: String? = null,
        val message: String? = null
    )

    @Keep
    data class TimeSeriesResult(
        val meta: Meta? = null,
        val values: List<Value>? = null,
        val status: String? = null,
        val message: String? = null
    ) {
        @Keep
        data class Meta(val currency: String? = null)

        @Keep
        data class Value(val datetime: LocalDate? = null, val close: String? = null)
    }
}
