package org.totschnig.myexpenses.fragment.preferences

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class WebUiUrlTest {
    @Test
    fun copiesOnlyFullHttpUrls() {
        assertThat(copyableWebUiUrl("http://192.168.1.20:9000"))
            .isEqualTo("http://192.168.1.20:9000")
        assertThat(copyableWebUiUrl("https://192.168.1.20:9000"))
            .isEqualTo("https://192.168.1.20:9000")
        assertThat(copyableWebUiUrl("Listening on port 9000")).isNull()
        assertThat(copyableWebUiUrl(null)).isNull()
    }
}
