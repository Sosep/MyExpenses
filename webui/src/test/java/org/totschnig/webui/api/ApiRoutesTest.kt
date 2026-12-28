package org.totschnig.webui.api

import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.serialization.gson.gson
import io.ktor.server.application.install
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.response.respond
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiRoutesTest {
    @Test
    fun `accounts are returned as json`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/accounts")
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("Everyday"))
    }

    @Test
    fun `transactions are paginated`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/transactions?accountId=1&from=2026-11-01&to=2026-11-30&limit=10&offset=0"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"total\":1"))
        assertTrue(response.bodyAsText().contains("\"limit\":10"))
    }

    @Test
    fun `missing account id is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/transactions")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("missing_accountId"))
    }

    @Test
    fun `invalid date is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/transactions?accountId=1&from=17-11-2026")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_from"))
    }

    @Test
    fun `unknown transaction is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/transactions/99")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("transaction_not_found"))
    }

    @Test
    fun `create returns 201 and location`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/transactions") {
            contentType(ContentType.Application.Json)
            setBody("""{"accountId":1,"amountMinor":-1234,"date":"2026-11-17"}""")
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/transactions/1", response.headers[HttpHeaders.Location])
        assertEquals(-1234L, fake.created?.amountMinor ?: 0L)
    }

    @Test
    fun `update of a non-simple transaction is a 409`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/transactions/2") {
            contentType(ContentType.Application.Json)
            setBody("""{"accountId":1,"amountMinor":-1234,"date":"2026-11-17"}""")
        }
        assertEquals(HttpStatusCode.Conflict, response.status)
        assertTrue(response.bodyAsText().contains("unsupported_kind"))
    }

    @Test
    fun `delete returns 204 and unknown id returns 404`() = testApplication {
        installRoutes(FakeDataSource())
        val deleted = client.delete("/api/v1/transactions/1")
        assertEquals(HttpStatusCode.NoContent, deleted.status)
        val missing = client.delete("/api/v1/transactions/9")
        assertEquals(HttpStatusCode.NotFound, missing.status)
    }

    @Test
    fun `grouped periods carry their first date`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/grouped?accountId=1&grouping=MONTH" +
                "&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"firstDate\":\"2026-11-03\""))
    }

    @Test
    fun `grouped months keep the api month index`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/grouped?accountId=1&grouping=MONTH" +
                "&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        // November is 10: the route must not shift the index the provider sends.
        assertTrue(response.bodyAsText().contains("\"second\":10"))
    }

    @Test
    fun `invalid grouping is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/reports/grouped?accountId=1&grouping=BAD")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_grouping"))
    }

    @Test
    fun `grouped periods apply the transaction filters`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/reports/grouped?accountId=1&grouping=MONTH&type=expense" +
                "&categoryId=2&payeeId=3&q=cafe&status=CLEARED&transfer=false"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("expense", fake.lastGroupType)
        val filters = fake.lastGroupFilters
        assertEquals(listOf(2L), filters.categoryIds)
        assertEquals(listOf(3L), filters.payeeIds)
        assertEquals("cafe", filters.text)
        assertEquals(listOf("CLEARED"), filters.statuses)
        assertEquals(false, filters.transfer)
    }

    @Test
    fun `malformed body is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/transactions") {
            contentType(ContentType.Application.Json)
            setBody("not json")
        }
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_body"))
    }

    @Test
    fun `create transfer returns 201 and location`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/transfers") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"fromAccountId":1,"toAccountId":2,"amountMinor":5000,"date":"2026-11-17"}"""
            )
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/transactions/2", response.headers[HttpHeaders.Location])
        assertEquals(2L, fake.createdTransfer?.toAccountId)
    }

    @Test
    fun `transfer to the same account is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/transfers") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"fromAccountId":1,"toAccountId":1,"amountMinor":5000,"date":"2026-11-17"}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("invalid_transfer"))
    }

    @Test
    fun `create split returns 201`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/split-transactions") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"amountMinor":-10000,"date":"2026-11-17","parts":[{"amountMinor":-10000,"categoryId":2}]}"""
            )
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals(1, fake.createdSplit?.parts?.size ?: 0)
    }

    @Test
    fun `split with wrong sum is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/split-transactions") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"amountMinor":-10000,"date":"2026-11-17","parts":[{"amountMinor":-9000,"categoryId":2}]}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("validation_failed"))
    }

    @Test
    fun `update transfer of another kind is a 409`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/transfers/2") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"fromAccountId":1,"toAccountId":2,"amountMinor":5000,"date":"2026-11-17"}"""
            )
        }
        assertEquals(HttpStatusCode.Conflict, response.status)
    }

    @Test
    fun `account by id returns the same shape`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/accounts/1")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"typeName\":\"BANK\""))
        assertTrue(body.contains("\"openingBalanceMinor\":0"))
    }

    @Test
    fun `unknown account is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/accounts/99")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("account_not_found"))
    }

    @Test
    fun `account types are listed`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/account-types")
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"name\":\"BANK\""))
    }

    @Test
    fun `create account returns 201 and location`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/accounts") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Test","type":"2","currency":"EUR","openingBalanceMinor":0}""")
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/accounts/1", response.headers[HttpHeaders.Location])
        assertTrue(response.bodyAsText().contains("\"label\":\"Test\""))
    }

    @Test
    fun `delete account returns 204 and unknown id 404`() = testApplication {
        installRoutes(FakeDataSource())
        assertEquals(HttpStatusCode.NoContent, client.delete("/api/v1/accounts/1").status)
        assertEquals(HttpStatusCode.NotFound, client.delete("/api/v1/accounts/99").status)
    }

    @Test
    fun `paging outside the contract is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        for (query in listOf("limit=0", "limit=501", "offset=-1")) {
            val response = client.get("/api/v1/transactions?accountId=1&$query")
            assertEquals(query, HttpStatusCode.BadRequest, response.status)
        }
    }

    @Test
    fun `budgets are returned as json`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("Groceries"))
        assertTrue(body.contains("MONTH"))
    }

    @Test
    fun `budgets expose their filter`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"categoryIds\":[2,5]"))
        assertTrue(body.contains("\"statuses\":[\"CLEARED\"]"))
    }

    @Test
    fun `budget progress returns period totals`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1?year=2026&second=10")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"allocatedMinor\":40000"))
        assertTrue(body.contains("\"spentMinor\":31200"))
        assertTrue(body.contains("\"remainingMinor\":8800"))
        assertTrue(body.contains("November 2026"))
    }

    @Test
    fun `budget progress accepts January as index zero`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1?year=2026&second=0")
        assertEquals(HttpStatusCode.OK, response.status)
    }

    @Test
    fun `budget progress with an out of range month is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1?year=2026&second=12")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_period"))
    }

    @Test
    fun `budget progress with a negative month is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1?year=2026&second=-1")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_period"))
    }

    @Test
    fun `half a budget period is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1?year=2026")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_period"))
    }

    @Test
    fun `budget breakdown returns the budget categories`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1/breakdown?year=2026&second=10")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"totalSpentMinor\":15123"))
        assertTrue(body.contains("\"totalAllocatedMinor\":36000"))
        assertTrue(body.contains("\"operationCount\":12"))
        assertTrue(body.contains("Supermercado"))
        assertTrue(body.contains("\"categoryId\":33"))
        assertTrue(body.contains("\"parentId\":25"))
    }

    @Test
    fun `budget breakdown accepts a date range`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/budgets/1/breakdown?from=2026-12-14&to=2026-12-27"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"periodStart\":\"2026-12-14\""))
        assertTrue(body.contains("\"periodEnd\":\"2026-12-27\""))
        assertTrue(body.contains("\"totalAllocatedMinor\":0"))
        assertTrue(body.contains("\"totalSpentMinor\":5000"))
        assertTrue(body.contains("\"operationCount\":3"))
        assertTrue(!body.contains("\"periodYear\":2026"))
    }

    @Test
    fun `half a budget breakdown range is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1/breakdown?from=2026-12-14")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_range"))
    }

    @Test
    fun `a reversed budget breakdown range is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/budgets/1/breakdown?from=2026-12-27&to=2026-12-14"
        )
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_range"))
    }

    @Test
    fun `budget breakdown of an unknown id is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/99/breakdown?year=2026&second=10")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("budget_not_found"))
    }

    @Test
    fun `unknown budget is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/99")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("budget_not_found"))
    }

    @Test
    fun `create budget returns 201 and location`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/budgets") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"title":"Groceries","grouping":"MONTH","amountMinor":40000}"""
            )
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/budgets/1", response.headers[HttpHeaders.Location])
        assertEquals("Groceries", fake.savedBudget?.title)
        assertEquals(40000L, fake.savedBudget?.amountMinor)
    }

    @Test
    fun `budget with invalid grouping is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/budgets") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"title":"Groceries","grouping":"FORTNIGHT","amountMinor":40000}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("invalid_grouping"))
    }

    @Test
    fun `one-time budget without dates is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/budgets") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"title":"Trip","grouping":"NONE","amountMinor":90000}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("validation_failed"))
    }

    @Test
    fun `update budget returns 200`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.put("/api/v1/budgets/1") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"accountId":1,"title":"Food","grouping":"MONTH","amountMinor":45000}"""
            )
        }
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("Food", fake.savedBudget?.title)
    }

    @Test
    fun `delete budget returns 204 and unknown id returns 404`() = testApplication {
        installRoutes(FakeDataSource())
        val deleted = client.delete("/api/v1/budgets/1")
        assertEquals(HttpStatusCode.NoContent, deleted.status)
        val missing = client.delete("/api/v1/budgets/9")
        assertEquals(HttpStatusCode.NotFound, missing.status)
        assertTrue(missing.bodyAsText().contains("budget_not_found"))
    }

    @Test
    fun `report summary returns totals`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/summary?accountId=1&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"incomeMinor\":300000"))
        assertTrue(body.contains("\"netMinor\":120000"))
        assertTrue(body.contains("\"count\":12"))
    }

    @Test
    fun `breakdown returns items with share`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&by=category&type=expense" +
                "&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("Groceries"))
        assertTrue(body.contains("\"share\":66.67"))
        assertTrue(body.contains("\"totalMinor\":180000"))
    }

    @Test
    fun `breakdown with invalid by is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&by=account&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_by"))
    }

    @Test
    fun `breakdown with invalid type is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&type=all&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_type"))
    }

    @Test
    fun `budget allocations are returned`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1/allocations?year=2026&second=10")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("Groceries"))
        assertTrue(body.contains("\"allocatedMinor\":30000"))
        assertTrue(body.contains("\"spentMinor\":20000"))
    }

    @Test
    fun `budget allocations can be updated`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.put("/api/v1/budgets/1/allocations") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"year":2026,"second":10,"allocations":[{"categoryId":2,"amountMinor":35000},{"categoryId":0,"amountMinor":45000,"oneTime":true}],"rollover":[{"categoryId":2,"amountMinor":5000}]}"""
            )
        }
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(35000L, fake.savedAllocations?.allocations?.first()?.amountMinor)
        assertEquals(5000L, fake.savedAllocations?.rollover?.first()?.amountMinor)
        assertEquals(45000L, fake.savedAllocations?.allocations?.last()?.amountMinor)
        assertEquals(true, fake.savedAllocations?.allocations?.last()?.oneTime)
    }

    @Test
    fun `report drill-down returns transactions`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/transactions?accountId=1&by=category&id=2" +
                "&type=expense&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"total\":1"))
        assertTrue(body.contains("\"kind\":\"SIMPLE\""))
    }

    @Test
    fun `duplicate budget returns 201`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/budgets/1/duplicate")
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/budgets/2", response.headers[HttpHeaders.Location])
        assertTrue(response.bodyAsText().contains("(copy)"))
    }

    @Test
    fun `transaction filters are passed to the data source`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/transactions?accountId=1&categoryId=2&payeeId=3&tagId=1&methodId=4"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(2L, fake.lastFilters["categoryId"])
        assertEquals(3L, fake.lastFilters["payeeId"])
        assertEquals(1L, fake.lastFilters["tagId"])
        assertEquals(4L, fake.lastFilters["methodId"])
    }

    @Test
    fun `repeated ids, text, amounts, status and transfer reach the data source`() =
        testApplication {
            val fake = FakeDataSource()
            installRoutes(fake)
            val response = client.get(
                "/api/v1/transactions?accountId=1&categoryId=2&categoryId=5" +
                    "&tagId=1&q=cafe&amountMin=100&amountMax=5000" +
                    "&status=CLEARED&status=RECONCILED&transfer=false"
            )
            assertEquals(HttpStatusCode.OK, response.status)
            val filters = fake.lastQueryFilters
            assertEquals(listOf(2L, 5L), filters.categoryIds)
            assertEquals(listOf(1L), filters.tagIds)
            assertEquals("cafe", filters.text)
            assertEquals(100L, filters.amountMin)
            assertEquals(5000L, filters.amountMax)
            assertEquals(listOf("CLEARED", "RECONCILED"), filters.statuses)
            assertEquals(false, filters.transfer)
        }

    @Test
    fun `an unknown status is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/transactions?accountId=1&status=NOPE")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_status"))
    }

    @Test
    fun `an inverted amount range is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/transactions?accountId=1&amountMin=500&amountMax=100")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_range"))
    }

    @Test
    fun `breakdown accepts all accounts`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=all&by=category&type=expense" +
                "&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"accountId\":0"))
    }

    @Test
    fun `ui preferences are empty until something is saved`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/ui-preferences")
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("{}", response.bodyAsText().trim())
    }

    @Test
    fun `partial ui preferences merge and the get returns the merged document`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val first = client.put("/api/v1/ui-preferences") {
            contentType(ContentType.Application.Json)
            setBody("""{"theme":"dark","accountId":2}""")
        }
        assertEquals(HttpStatusCode.OK, first.status)
        assertTrue(first.bodyAsText().contains("\"theme\":\"dark\""))
        val second = client.put("/api/v1/ui-preferences") {
            contentType(ContentType.Application.Json)
            setBody("""{"grouping":"WEEK","hideTotals":true}""")
        }
        assertEquals(HttpStatusCode.OK, second.status)
        val fetched = client.get("/api/v1/ui-preferences").bodyAsText()
        assertTrue(fetched.contains("\"theme\":\"dark\""))
        assertTrue(fetched.contains("\"accountId\":2"))
        assertTrue(fetched.contains("\"grouping\":\"WEEK\""))
        assertTrue(fetched.contains("\"hideTotals\":true"))
    }

    @Test
    fun `invalid ui preferences are a 422 with the offending fields`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/ui-preferences") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"theme":"blue","grouping":"FORTNIGHT","accountId":0,""" +
                    """"reportMonth":"2026-13","locale":"fr"}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("validation_failed"))
        assertTrue(body.contains("\"theme\""))
        assertTrue(body.contains("\"grouping\""))
        assertTrue(body.contains("\"accountId\""))
        assertTrue(body.contains("\"reportMonth\""))
        assertTrue(body.contains("\"locale\""))
    }

    @Test
    fun `unknown ui preference fields are ignored`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/ui-preferences") {
            contentType(ContentType.Application.Json)
            setBody("""{"theme":"light","futureField":"whatever"}""")
        }
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"theme\":\"light\""))
    }

    @Test
    fun `budget history is returned`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/budgets/1/history?months=3")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("November 2026"))
        assertTrue(body.contains("\"allocatedMinor\":40000"))
    }

    @Test
    fun `accounts carry the portfolio role`() = testApplication {
        installRoutes(FakeDataSource())
        val body = client.get("/api/v1/accounts").bodyAsText()
        assertTrue(body.contains("\"portfolioRole\":\"CONTAINER\""))
        assertTrue(body.contains("\"valuationMinor\":37500"))
    }

    @Test
    fun `create portfolio returns 201 and the account location`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/portfolios") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"label":"Joint","type":"6","currency":"USD","color":0,
                   "dynamicExchangeRates":false,"exchangeRate":1.1}"""
            )
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/accounts/7", response.headers[HttpHeaders.Location])
        assertEquals("Joint", fake.createdPortfolio?.label)
    }

    @Test
    fun `portfolio without exchange rate is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/portfolios") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Joint","type":"6","currency":"USD"}""")
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("missing_exchangeRate"))
    }

    @Test
    fun `a second portfolio without licence is a 409`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/portfolios") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Limited","type":"6","currency":"EUR"}""")
        }
        assertEquals(HttpStatusCode.Conflict, response.status)
        assertTrue(response.bodyAsText().contains("portfolio_limit_reached"))
    }

    @Test
    fun `portfolio assets return valuation`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/portfolios/7/assets")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"cashMinor\":25000"))
        assertTrue(body.contains("\"valuationMinor\":37500"))
        assertTrue(body.contains("\"symbol\":\"AAPL\""))
    }

    @Test
    fun `unknown portfolio assets are a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/portfolios/99/assets")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("portfolio_not_found"))
    }

    @Test
    fun `portfolio trades are paginated`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/portfolios/7/trades?limit=10&offset=0")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"type\":\"BUY\""))
        assertTrue(body.contains("\"limit\":10"))
    }

    @Test
    fun `portfolio trade detail is returned`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/portfolios/7/trades/71")
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"price\":\"50.0\""))
    }

    @Test
    fun `unknown portfolio trade is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/portfolios/7/trades/99")
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("trade_not_found"))
    }

    @Test
    fun `portfolio update responds with the saved portfolio`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/portfolios/7") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Joint II","type":"6","currency":"EUR"}""")
        }
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("Joint"))
    }

    @Test
    fun `create trade returns 201 and the trade location`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.post("/api/v1/portfolios/7/trades") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"type":"BUY","assetSymbol":"AAPL","quantity":"3","price":"5",
                   "feeMinor":500,"fundingSource":"PORTFOLIO","date":"2026-11-12"}"""
            )
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals(
            "/api/v1/portfolios/7/trades/71",
            response.headers[HttpHeaders.Location]
        )
        assertEquals("BUY", fake.createdTrade?.type)
    }

    @Test
    fun `deposit funded by portfolio cash is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/portfolios/7/trades") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"type":"DEPOSIT","quantity":"100","fundingSource":"PORTFOLIO",
                   "date":"2026-11-12"}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
    }

    @Test
    fun `update trade responds with the stored operation`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/portfolios/7/trades/71") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"type":"BUY","assetSymbol":"AAPL","quantity":"1","price":"5.2",
                   "fundingSource":"ACCOUNT","peerAccountId":1,"date":"2026-11-09"}"""
            )
        }
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"type\":\"BUY\""))
    }

    @Test
    fun `update trade cannot change the operation family`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/portfolios/7/trades/71") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"type":"DEPOSIT","quantity":"100",
                   "fundingSource":"ACCOUNT","peerAccountId":1,"date":"2026-11-09"}"""
            )
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("unsupported_trade_change"))
    }

    @Test
    fun `create category returns 201 and location`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/categories") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Travel","type":1}""")
        }
        assertEquals(HttpStatusCode.Created, response.status)
        assertEquals("/api/v1/categories/8", response.headers[HttpHeaders.Location])
    }

    @Test
    fun `deleting a category in use is a 409 without remap`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.delete("/api/v1/categories/2")
        assertEquals(HttpStatusCode.Conflict, response.status)
        assertTrue(response.bodyAsText().contains("category_in_use"))
    }

    @Test
    fun `deleting a category with remap returns 204`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.delete("/api/v1/categories/2?remapTo=1")
        assertEquals(HttpStatusCode.NoContent, response.status)
        assertEquals(2L to 1L, fake.deletedCategory)
    }

    @Test
    fun `create and delete a method`() = testApplication {
        installRoutes(FakeDataSource())
        val created = client.post("/api/v1/methods") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Bizum","type":0,"accountTypes":["2"]}""")
        }
        assertEquals(HttpStatusCode.Created, created.status)
        val deleted = client.delete("/api/v1/methods/4")
        assertEquals(HttpStatusCode.NoContent, deleted.status)
    }

    @Test
    fun `create tag returns 201`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/tags") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"holiday"}""")
        }
        assertEquals(HttpStatusCode.Created, response.status)
    }

    @Test
    fun `create payee finds or creates by trimmed name`() = testApplication {
        installRoutes(FakeDataSource())
        val created = client.post("/api/v1/payees") {
            contentType(ContentType.Application.Json)
            setBody("""{"name":"  Supermarket "}""")
        }
        assertEquals(HttpStatusCode.Created, created.status)
        assertEquals("/api/v1/payees/3", created.headers[HttpHeaders.Location])
        assertTrue(created.bodyAsText().contains("\"id\":3"))
        assertTrue(created.bodyAsText().contains("\"name\":\"Supermarket\""))
        val existing = client.post("/api/v1/payees") {
            contentType(ContentType.Application.Json)
            setBody("""{"name":"Supermarket"}""")
        }
        assertEquals(HttpStatusCode.OK, existing.status)
        assertTrue(existing.bodyAsText().contains("\"id\":3"))
        val list = client.get("/api/v1/payees").bodyAsText()
        assertEquals(3, Regex("\"name\":").findAll(list).count())
    }

    @Test
    fun `empty payee name is a 422`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.post("/api/v1/payees") {
            contentType(ContentType.Application.Json)
            setBody("""{"name":"   "}""")
        }
        assertEquals(HttpStatusCode.UnprocessableEntity, response.status)
        assertTrue(response.bodyAsText().contains("validation_failed"))
        assertTrue(response.bodyAsText().contains("\"name\""))
    }

    @Test
    fun `currencies list and create`() = testApplication {
        installRoutes(FakeDataSource())
        val list = client.get("/api/v1/currencies")
        assertEquals(HttpStatusCode.OK, list.status)
        assertTrue(list.bodyAsText().contains("\"code\":\"EUR\""))
        val created = client.post("/api/v1/currencies") {
            contentType(ContentType.Application.Json)
            setBody(
                """{"code":"TSLA","symbol":"TSLA","fractionDigits":4,"commodityType":"SECURITY"}"""
            )
        }
        assertEquals(HttpStatusCode.Created, created.status)
    }

    @Test
    fun `deleting a used currency is a 409`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.delete("/api/v1/currencies/EUR")
        assertEquals(HttpStatusCode.Conflict, response.status)
        assertTrue(response.bodyAsText().contains("currency_still_used"))
    }

    @Test
    fun `prices are listed and saved`() = testApplication {
        installRoutes(FakeDataSource())
        val list = client.get("/api/v1/prices?commodity=AAPL")
        assertEquals(HttpStatusCode.OK, list.status)
        assertTrue(list.bodyAsText().contains("\"value\":5.0"))
        val saved = client.post("/api/v1/prices") {
            contentType(ContentType.Application.Json)
            setBody("""{"commodity":"AAPL","date":"2026-11-20","value":5.5}""")
        }
        assertEquals(HttpStatusCode.Created, saved.status)
    }

    @Test
    fun `unknown trade update is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/portfolios/7/trades/99") {
            contentType(ContentType.Application.Json)
            setBody("""{"type":"SELL","quantity":"1","price":"5","date":"2026-11-09"}""")
        }
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("trade_not_found"))
    }

    @Test
    fun `unknown portfolio update is a 404`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.put("/api/v1/portfolios/99") {
            contentType(ContentType.Application.Json)
            setBody("""{"label":"Joint II","type":"6","currency":"EUR"}""")
        }
        assertEquals(HttpStatusCode.NotFound, response.status)
        assertTrue(response.bodyAsText().contains("portfolio_not_found"))
    }

    @Test
    fun `manual price update and delete require an existing row`() = testApplication {
        installRoutes(FakeDataSource())
        val updated = client.put("/api/v1/prices/AAPL/2026-11-19") {
            contentType(ContentType.Application.Json)
            setBody("""{"commodity":"AAPL","date":"2026-11-19","value":6.0}""")
        }
        assertEquals(HttpStatusCode.OK, updated.status)

        val missing = client.put("/api/v1/prices/AAPL/2026-11-20") {
            contentType(ContentType.Application.Json)
            setBody("""{"commodity":"AAPL","date":"2026-11-20","value":6.0}""")
        }
        assertEquals(HttpStatusCode.NotFound, missing.status)
        assertTrue(missing.bodyAsText().contains("price_not_found"))

        val deleted = client.delete("/api/v1/prices/AAPL/2026-11-19")
        assertEquals(HttpStatusCode.NoContent, deleted.status)
        val unknown = client.delete("/api/v1/prices/AAPL/2026-11-20")
        assertEquals(HttpStatusCode.NotFound, unknown.status)
    }

    @Test
    fun `updating or deleting an unknown method, tag or currency is a 404`() =
        testApplication {
            installRoutes(FakeDataSource())
            val method = client.put("/api/v1/methods/99") {
                contentType(ContentType.Application.Json)
                setBody("""{"label":"X","type":0}""")
            }
            assertEquals(HttpStatusCode.NotFound, method.status)
            assertTrue(method.bodyAsText().contains("method_not_found"))

            val tag = client.put("/api/v1/tags/99") {
                contentType(ContentType.Application.Json)
                setBody("""{"label":"x"}""")
            }
            assertEquals(HttpStatusCode.NotFound, tag.status)

            val currency = client.put("/api/v1/currencies/XXX") {
                contentType(ContentType.Application.Json)
                setBody("""{"symbol":"X"}""")
            }
            assertEquals(HttpStatusCode.NotFound, currency.status)

            assertEquals(
                HttpStatusCode.NotFound,
                client.delete("/api/v1/methods/99").status
            )
            assertEquals(HttpStatusCode.NotFound, client.delete("/api/v1/tags/99").status)
            assertEquals(
                HttpStatusCode.NotFound,
                client.delete("/api/v1/currencies/XXX").status
            )
        }

    @Test
    fun `summary carries the refunds`() = testApplication {
        installRoutes(FakeDataSource())
        val body = client.get(
            "/api/v1/reports/summary?accountId=1&from=2026-11-01&to=2026-11-30"
        ).bodyAsText()
        assertTrue(body.contains("\"returnsMinor\":5000"))
    }

    @Test
    fun `summary carries the operation count of each flow side`() = testApplication {
        installRoutes(FakeDataSource())
        val body = client.get(
            "/api/v1/reports/summary?accountId=1&from=2026-11-01&to=2026-11-30"
        ).bodyAsText()
        assertTrue(body.contains("\"count\":12"))
        assertTrue(body.contains("\"expenseCount\":10"))
        assertTrue(body.contains("\"incomeCount\":2"))
    }

    @Test
    fun `balance series validates its parameters`() = testApplication {
        installRoutes(FakeDataSource())
        val missing = client.get("/api/v1/reports/balance-series?from=2026-11-01")
        assertEquals(HttpStatusCode.BadRequest, missing.status)
        assertTrue(missing.bodyAsText().contains("missing_accountIds"))

        val granularity = client.get(
            "/api/v1/reports/balance-series?accountIds=1&from=2026-11-01&to=2026-11-30" +
                "&granularity=hour"
        )
        assertEquals(HttpStatusCode.BadRequest, granularity.status)
        assertTrue(granularity.bodyAsText().contains("invalid_granularity"))

        val unknown = client.get(
            "/api/v1/reports/balance-series?accountIds=99&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.NotFound, unknown.status)
        assertTrue(unknown.bodyAsText().contains("account_not_found"))
    }

    @Test
    fun `balance series returns the selected accounts and the used granularity`() =
        testApplication {
            val fake = FakeDataSource()
            installRoutes(fake)
            val response = client.get(
                "/api/v1/reports/balance-series?accountIds=1,7&from=2026-11-01" +
                    "&to=2026-11-30&granularity=week"
            )
            assertEquals(HttpStatusCode.OK, response.status)
            assertEquals(listOf(1L, 7L), fake.lastBalanceIds)
            assertEquals("week", fake.lastGranularity)
            val body = response.bodyAsText()
            assertTrue(body.contains("\"granularity\":\"WEEK\""))
            assertTrue(body.contains("\"startBalanceMinor\""))
        }

    @Test
    fun `breakdown expands a category to its branch`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&by=category&type=expense" +
                "&from=2026-11-01&to=2026-11-30&categoryId=1"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(listOf(1L, 2L, 3L), fake.lastBreakdownCategories)
    }

    @Test
    fun `breakdown with compare previous merges the previous period`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&by=category&type=expense" +
                "&from=2026-11-01&to=2026-11-30&compare=previous"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"previousTotalMinor\":150000"))
        assertTrue(body.contains("\"previousAmountMinor\":90000"))
        // Leisure only existed before: it stays with a zero current amount.
        assertTrue(body.contains("Leisure"))
        assertTrue(body.contains("\"previousAmountMinor\":60000"))
    }

    @Test
    fun `breakdown with invalid compare is a 400`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/breakdown?accountId=1&by=category&type=expense" +
                "&from=2026-11-01&to=2026-11-30&compare=next"
        )
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertTrue(response.bodyAsText().contains("invalid_compare"))
    }

    @Test
    fun `summary passes its criteria to the data source`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/reports/summary?accountId=1&from=2026-11-01&to=2026-11-30" +
                "&categoryId=2&payeeId=3&methodId=4&status=CLEARED"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(listOf(2L), fake.lastSummaryFilters.categoryIds)
        assertEquals(listOf(3L), fake.lastSummaryFilters.payeeIds)
        assertEquals(listOf(4L), fake.lastSummaryFilters.methodIds)
        assertEquals(listOf("CLEARED"), fake.lastSummaryFilters.statuses)
    }

    @Test
    fun `budget variance returns allocated and spent per category`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get(
            "/api/v1/reports/budget-variance?from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"budgetId\":1"))
        assertTrue(body.contains("\"allocatedMinor\":40000"))
        assertTrue(body.contains("\"varianceMinor\":9000"))
        assertTrue(body.contains("\"unaccountedMinor\":200"))
    }

    @Test
    fun `annual returns twelve months with server totals`() = testApplication {
        installRoutes(FakeDataSource())
        val response = client.get("/api/v1/reports/annual?accountId=1&to=2026-11-30")
        assertEquals(HttpStatusCode.OK, response.status)
        val body = response.bodyAsText()
        assertTrue(body.contains("\"from\":\"2025-12-01\""))
        assertTrue(body.contains("\"month\":\"2026-11\""))
        assertTrue(body.contains("\"budgetAllocatedMinor\":40000"))
        assertTrue(body.contains("\"avgMonthlyNetMinor\":120000"))
    }

    @Test
    fun `report transactions without group list one account range`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/reports/transactions?accountId=1&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(null, fake.lastReportTransactionsBy)

        val all = client.get(
            "/api/v1/reports/transactions?accountId=all&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.BadRequest, all.status)
        assertTrue(all.bodyAsText().contains("invalid_filter"))
    }

    @Test
    fun `grouped accepts all accounts`() = testApplication {
        val fake = FakeDataSource()
        installRoutes(fake)
        val response = client.get(
            "/api/v1/reports/grouped?accountId=all&grouping=MONTH" +
                "&from=2026-11-01&to=2026-11-30"
        )
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(0L, fake.lastGroupAccountId)
    }

    @Test
    fun `investments are returned`() = testApplication {
        installRoutes(FakeDataSource())
        val body = client.get("/api/v1/reports/investments").bodyAsText()
        assertTrue(body.contains("\"lastValuationDate\":\"2026-11-01\""))
        assertTrue(body.contains("\"costKnown\":true"))
        assertTrue(body.contains("\"symbol\":\"AAPL\""))
    }
}

private fun ApplicationTestBuilder.installRoutes(dataSource: WebApiDataSource) {
    application {
        install(ContentNegotiation) {
            gson()
        }
        install(StatusPages) {
            exception<BadRequestException> { call, _ ->
                call.respond(
                    HttpStatusCode.BadRequest,
                    ApiError("invalid_body", "Malformed request body")
                )
            }
            exception<ApiException> { call, cause ->
                call.respond(
                    cause.status,
                    ApiError(cause.code, cause.message, cause.fields)
                )
            }
        }
        routing {
            ApiRoutes(dataSource).register(this)
        }
    }
}

// The fake implements the whole interface for the route tests; it grows
// with the API by design, so the size rule does not apply to it.
@Suppress("LargeClass")
private class FakeDataSource : WebApiDataSource {
    var created: TransactionWriteDto? = null
    var createdTransfer: TransferWriteDto? = null
    var createdSplit: SplitWriteDto? = null
    var savedBudget: BudgetWriteDto? = null
    var savedAllocations: BudgetAllocationsWriteDto? = null
    var lastFilters: Map<String, Long?> = emptyMap()
    var lastQueryFilters: TransactionQueryFilters = TransactionQueryFilters()
    var lastGroupType: String? = null
    var lastGroupFilters: TransactionQueryFilters = TransactionQueryFilters()
    var lastGroupAccountId: Long? = null
    var lastBreakdownCategories: List<Long> = emptyList()
    var lastSummaryFilters: TransactionQueryFilters = TransactionQueryFilters()
    var lastReportTransactionsBy: String? = "unset"
    var lastBalanceIds: List<Long> = emptyList()
    var lastGranularity: String? = null
    var uiPreferences = UiPreferencesDto()
    private val sample = sampleTransaction()

    override fun meta() = MetaDto(
        appVersion = "test",
        serverTime = "2026-11-17T10:00:00",
        timeZone = "Europe/Madrid",
        locale = "en-GB",
        homeCurrency = "EUR",
        preferences = PreferencesDto(timeEnabled = false, valueDateEnabled = false)
    )

    override suspend fun uiPreferences() = uiPreferences

    override suspend fun updateUiPreferences(body: UiPreferencesDto): UiPreferencesDto {
        val fields = body.validationFields()
        if (fields.isNotEmpty()) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "validation_failed",
                "Invalid preferences",
                fields
            )
        }
        uiPreferences = uiPreferences.mergedWith(body)
        return uiPreferences
    }

    override suspend fun account(id: Long) = accounts().firstOrNull { it.id == id }

    override fun accountTypes() = listOf(
        AccountTypeDto(id = 1, name = "CASH", isAsset = true, supportsReconciliation = false),
        AccountTypeDto(id = 2, name = "BANK", isAsset = true, supportsReconciliation = true)
    )

    override suspend fun createAccount(body: AccountWriteDto) = sampleAccount(body.label ?: "New")

    override suspend fun updateAccount(id: Long, body: AccountWriteDto) =
        sampleAccount(body.label ?: "Everyday")

    override suspend fun deleteAccount(id: Long) = id == 1L

    override fun accounts() = listOf(
        sampleAccount(),
        samplePortfolio()
    )

    override fun categories() = listOf(
        CategoryDto(1, null, "Food", 0, null, 1),
        CategoryDto(2, 1, "Groceries", 1, null, null),
        CategoryDto(3, 1, "Restaurants", 1, null, null)
    )

    private val payeeList = mutableListOf(
        PayeeDto(1, "Mercadona"),
        PayeeDto(2, "Cafe")
    )

    override fun payees() = payeeList

    override suspend fun createPayee(body: PayeeWriteDto): PayeeResolution {
        val name = body.name?.trim().orEmpty()
        if (name.isBlank()) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "validation_failed",
                "Missing name",
                mapOf("name" to "Required")
            )
        }
        val existing = payeeList.firstOrNull { it.name == name }
        if (existing != null) return PayeeResolution(existing, created = false)
        val created = PayeeDto((payeeList.maxOfOrNull { it.id } ?: 0L) + 1, name)
        payeeList.add(created)
        return PayeeResolution(created, created = true)
    }

    override fun tags() = emptyList<TagDto>()

    override fun methods() = emptyList<MethodDto>()

    override fun transactionPage(
        accountId: Long,
        from: LocalDate?,
        to: LocalDate?,
        type: String?,
        filters: TransactionQueryFilters,
        limit: Int,
        offset: Int
    ): PageDto<TransactionDto> {
        lastFilters = mapOf(
            "categoryId" to filters.categoryIds.firstOrNull(),
            "payeeId" to filters.payeeIds.firstOrNull(),
            "tagId" to filters.tagIds.firstOrNull(),
            "methodId" to filters.methodIds.firstOrNull()
        )
        lastQueryFilters = filters
        return PageDto(
            items = listOf(sample),
            total = 1,
            limit = limit,
            offset = offset
        )
    }

    override fun transaction(id: Long) = sample.takeIf { id == 1L }

    override fun groups(
        accountId: Long,
        grouping: String,
        from: LocalDate,
        to: LocalDate,
        type: String?,
        filters: TransactionQueryFilters
    ) = listOf(GroupDto(2026, 10, 1000, -500, 0, firstDate = "2026-11-03")).also {
        lastGroupType = type
        lastGroupFilters = filters
        lastGroupAccountId = accountId
    }

    override suspend fun budgetAllocations(id: Long, year: Int?, second: Int?) =
        if (id == 1L) {
            listOf(
                BudgetAllocationDto(
                    categoryId = 2,
                    label = "Groceries",
                    level = 1,
                    parentId = 1,
                    allocatedMinor = 30000,
                    spentMinor = 20000
                )
            )
        } else {
            emptyList()
        }

    override suspend fun budgetHistory(id: Long, months: Int): List<BudgetHistoryPointDto> =
        if (id == 1L) {
            listOf(
                BudgetHistoryPointDto(
                    periodYear = 2026,
                    periodSecond = 11,
                    periodDescription = "November 2026",
                    allocatedMinor = 40000,
                    spentMinor = 31200,
                    remainingMinor = 8800
                )
            )
        } else {
            emptyList()
        }

    override suspend fun updateBudgetAllocations(
        id: Long,
        body: BudgetAllocationsWriteDto
    ): List<BudgetAllocationDto> {
        if (id != 1L) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "budget_not_found",
                "Budget not found"
            )
        }
        savedAllocations = body
        return budgetAllocations(id, body.year, body.second)
    }

    override suspend fun createBudget(body: BudgetWriteDto): BudgetDto {
        if (body.grouping !in setOf("DAY", "WEEK", "MONTH", "YEAR", "NONE")) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "invalid_grouping",
                "Invalid grouping"
            )
        }
        if (body.grouping == "NONE" && (body.start == null || body.end == null)) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "validation_failed",
                "Missing start or end"
            )
        }
        savedBudget = body
        return sampleBudget().copy(criteria = body.criteria)
    }

    override suspend fun duplicateBudget(id: Long): BudgetDto {
        if (id != 1L) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "budget_not_found",
                "Budget not found"
            )
        }
        return sampleBudget().copy(id = 2, title = "Groceries (copy)")
    }

    override suspend fun updateBudget(id: Long, body: BudgetWriteDto): BudgetDto {
        if (id != 1L) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "budget_not_found",
                "Budget not found"
            )
        }
        savedBudget = body
        return sampleBudget().copy(criteria = body.criteria)
    }

    override suspend fun deleteBudget(id: Long) = id == 1L

    override fun summary(
        accountId: Long,
        from: LocalDate,
        to: LocalDate,
        filters: TransactionQueryFilters
    ): ReportSummaryDto {
        lastSummaryFilters = filters
        return ReportSummaryDto(
            accountId = accountId,
            from = from.toString(),
            to = to.toString(),
            currency = "EUR",
            fractionDigits = 2,
            incomeMinor = 300000,
            expensesMinor = -180000,
            netMinor = 120000,
            count = 12,
            expenseCount = 10,
            incomeCount = 2,
            returnsMinor = 5000
        )
    }

    override fun breakdown(
        accountId: Long,
        by: String,
        type: String,
        from: LocalDate,
        to: LocalDate,
        categoryIds: List<Long>,
        comparePrevious: Boolean
    ): BreakdownDto {
        lastBreakdownCategories = categoryIds
        val current = BreakdownDto(
            accountId = accountId,
            from = from.toString(),
            to = to.toString(),
            by = by,
            type = type,
            currency = "EUR",
            fractionDigits = 2,
            totalMinor = 180000,
            items = listOf(
                BreakdownItemDto(1, "Food > Groceries", 120000, 8, 66.67),
                BreakdownItemDto(2, "Transport", 60000, 4, 33.33)
            )
        )
        if (!comparePrevious) return current
        val previous = BreakdownDto(
            accountId = accountId,
            from = from.minusDays(30).toString(),
            to = from.minusDays(1).toString(),
            by = by,
            type = type,
            currency = "EUR",
            fractionDigits = 2,
            totalMinor = 150000,
            items = listOf(
                BreakdownItemDto(1, "Food > Groceries", 90000, 6, 60.0),
                BreakdownItemDto(3, "Leisure", 60000, 3, 40.0)
            )
        )
        return mergeBreakdownWithPrevious(current, previous)
    }

    override fun balanceSeries(
        accounts: List<AccountDto>,
        from: LocalDate,
        to: LocalDate,
        granularity: String
    ): BalanceSeriesDto {
        lastBalanceIds = accounts.map { it.id }
        lastGranularity = granularity
        return BalanceSeriesDto(
            from = from.toString(),
            to = to.toString(),
            granularity = if (granularity == "auto") "DAY" else granularity.uppercase(),
            mixedCurrencies = false,
            currencies = listOf(CurrencyRefDto("EUR", 2)),
            accounts = accounts.map { account ->
                BalanceAccountSeriesDto(
                    id = account.id,
                    label = account.label,
                    color = account.color,
                    currency = account.currency,
                    fractionDigits = account.fractionDigits,
                    startBalanceMinor = 100000,
                    firstTransactionDate = "2026-11-03",
                    periodIncomeMinor = 300000,
                    periodExpensesMinor = -180000,
                    series = listOf(
                        BalancePointDto(from.toString(), 100000),
                        BalancePointDto(to.toString(), 420000)
                    )
                )
            },
            totals = listOf(
                CurrencyBalanceTotalDto(
                    currency = "EUR",
                    fractionDigits = 2,
                    startBalanceMinor = 100000L * accounts.size,
                    periodIncomeMinor = 300000L * accounts.size,
                    periodExpensesMinor = -180000L * accounts.size,
                    series = listOf(
                        BalancePointDto(
                            from.toString(),
                            100000L * accounts.size,
                            assetsMinor = 100000L * accounts.size,
                            debtsMinor = 0L
                        ),
                        BalancePointDto(
                            to.toString(),
                            420000L * accounts.size,
                            assetsMinor = 420000L * accounts.size,
                            debtsMinor = 0L
                        )
                    )
                )
            )
        )
    }

    override fun investments() = InvestmentsDto(
        homeCurrency = "EUR",
        portfolios = listOf(
            InvestmentPortfolioDto(
                id = 7,
                label = "Investments",
                currency = "EUR",
                fractionDigits = 2,
                cashMinor = 50000,
                valuationMinor = 375000,
                costKnown = true,
                costMinor = 300000,
                resultMinor = 75000,
                lastValuationDate = "2026-11-01",
                assets = listOf(
                    InvestmentAssetDto(
                        symbol = "AAPL",
                        label = "Apple",
                        fractionDigits = 4,
                        quantityMinor = 10000,
                        priceMinor = 2.5,
                        lastPriceDate = "2026-11-01",
                        valuationMinor = 250000,
                        costKnown = true,
                        costMinor = 200000,
                        resultMinor = 50000
                    )
                )
            )
        ),
        totals = listOf(
            CurrencyInvestmentTotalDto(
                currency = "EUR",
                fractionDigits = 2,
                valuationMinor = 375000,
                costKnown = true,
                costMinor = 300000,
                resultMinor = 75000
            )
        )
    )

    override fun reportTransactions(
        accountId: Long,
        by: String?,
        groupId: Long?,
        type: String,
        from: LocalDate,
        to: LocalDate,
        limit: Int,
        offset: Int
    ): PageDto<TransactionDto> {
        lastReportTransactionsBy = by
        return PageDto(items = listOf(sample), total = 1, limit = limit, offset = offset)
    }

    override suspend fun budgetVariance(
        accountId: Long?,
        from: LocalDate,
        to: LocalDate
    ) = listOf(
        BudgetVarianceDto(
            budgetId = 1,
            title = "Groceries",
            accountId = accountId ?: 1,
            currency = "EUR",
            fractionDigits = 2,
            grouping = "MONTH",
            periodStart = from.toString(),
            periodEnd = to.toString(),
            allocatedMinor = 40000,
            spentMinor = 31200,
            remainingMinor = 8800,
            unaccountedMinor = 200,
            categories = listOf(
                BudgetVarianceCategoryDto(
                    categoryId = 2,
                    label = "Food > Groceries",
                    level = 2,
                    parentId = 1,
                    allocatedMinor = 40000,
                    spentMinor = 31000,
                    varianceMinor = 9000,
                    share = 99.36
                )
            )
        )
    )

    override suspend fun annual(accountId: Long, to: LocalDate): AnnualDto {
        val first = to.withDayOfMonth(1).minusMonths(11)
        val months = (0..11).map { offset ->
            val month = first.plusMonths(offset.toLong())
            AnnualMonthDto(
                month = month.toString().take(7),
                incomeMinor = 300000,
                expensesMinor = -180000,
                netMinor = 120000,
                count = 12,
                budgetAllocatedMinor = 40000
            )
        }
        return AnnualDto(
            accountId = accountId,
            from = first.toString(),
            to = to.toString(),
            currency = "EUR",
            fractionDigits = 2,
            months = months,
            totals = AnnualTotalsDto(
                incomeMinor = 3600000,
                expensesMinor = -2160000,
                netMinor = 1440000,
                count = 144,
                avgMonthlyIncomeMinor = 300000,
                avgMonthlyExpensesMinor = -180000,
                avgMonthlyNetMinor = 120000,
                budgetAllocatedMinor = 480000
            )
        )
    }

    override suspend fun budgets() = listOf(sampleBudget())

    override suspend fun budgetProgress(id: Long, year: Int?, second: Int?) =
        if (id == 1L) sampleBudgetProgress() else null

    override suspend fun budgetBreakdown(
        id: Long,
        year: Int?,
        second: Int?,
        from: LocalDate?,
        to: LocalDate?
    ) = when {
        id != 1L -> null

        from != null && to != null -> sampleBudgetBreakdown().copy(
            periodYear = null,
            periodSecond = null,
            periodDescription = "$from – $to",
            periodStart = from.toString(),
            periodEnd = to.toString(),
            totalAllocatedMinor = 0,
            totalSpentMinor = 5000,
            operationCount = 3,
            categories = listOf(
                BudgetBreakdownCategoryDto(
                    categoryId = 33,
                    label = "Supermercado",
                    level = 2,
                    parentId = 25,
                    allocatedMinor = 0,
                    spentMinor = 5000,
                    rolloverPreviousMinor = 0,
                    rolloverNextMinor = 0
                )
            )
        )

        else -> sampleBudgetBreakdown()
    }

    override fun createTransaction(body: TransactionWriteDto): TransactionDto {
        created = body
        return sample
    }

    override fun updateTransaction(id: Long, body: TransactionWriteDto): TransactionDto {
        if (id == 2L) {
            throw ApiException(
                HttpStatusCode.Conflict,
                "unsupported_kind",
                "Transfers and split transactions need their own endpoint"
            )
        }
        return sample
    }

    override fun createTransfer(body: TransferWriteDto): TransactionDto {
        if (body.fromAccountId == body.toAccountId) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "invalid_transfer",
                "The two accounts must differ"
            )
        }
        createdTransfer = body
        return sampleTransfer()
    }

    override fun updateTransfer(id: Long, body: TransferWriteDto): TransactionDto {
        if (id == 2L) {
            throw ApiException(
                HttpStatusCode.Conflict,
                "unsupported_kind",
                "Not a transfer"
            )
        }
        createdTransfer = body
        return sampleTransfer()
    }

    override fun createSplit(body: SplitWriteDto): TransactionDto {
        val sum = body.parts?.sumOf { it.amountMinor ?: 0L } ?: 0L
        if (body.parts.isNullOrEmpty() || (body.amountMinor ?: 0L) != sum) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "validation_failed",
                "Sum of parts must equal the parent amount",
                mapOf("parts" to "Sum must equal amountMinor")
            )
        }
        createdSplit = body
        return sampleSplit()
    }

    override fun updateSplit(id: Long, body: SplitWriteDto): TransactionDto {
        if (id == 2L) {
            throw ApiException(
                HttpStatusCode.Conflict,
                "unsupported_kind",
                "Not a split transaction"
            )
        }
        return sampleSplit()
    }

    override fun deleteTransaction(id: Long) = id == 1L

    var createdPortfolio: PortfolioWriteDto? = null

    override suspend fun createPortfolio(body: PortfolioWriteDto): AccountDto {
        if (body.label == "Limited") {
            throw ApiException(
                HttpStatusCode.Conflict,
                "portfolio_limit_reached",
                "A licence is needed for more than one portfolio"
            )
        }
        // The contract the real datasource enforces: a fixed rate above zero is
        // required for a currency that is not the home one.
        if (body.currency == "USD" && (body.exchangeRate == null || body.exchangeRate <= 0.0)) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "missing_exchangeRate",
                "A fixed exchange rate above zero is required for a foreign currency"
            )
        }
        createdPortfolio = body
        return samplePortfolio()
    }

    override suspend fun updatePortfolio(id: Long, body: PortfolioWriteDto): AccountDto {
        if (id != PORTFOLIO_ID) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "portfolio_not_found",
                "Portfolio not found"
            )
        }
        return samplePortfolio()
    }

    override suspend fun portfolioAssets(id: Long): PortfolioAssetsDto {
        if (id != PORTFOLIO_ID) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "portfolio_not_found",
                "Portfolio not found"
            )
        }
        return samplePortfolioAssets()
    }

    override fun tradePage(portfolioId: Long, limit: Int, offset: Int): PageDto<TradeDto> {
        if (portfolioId != PORTFOLIO_ID) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "portfolio_not_found",
                "Portfolio not found"
            )
        }
        return PageDto(items = listOf(sampleTrade()), total = 1, limit = limit, offset = offset)
    }

    override fun trade(portfolioId: Long, transactionId: Long): TradeDto? =
        sampleTrade().takeIf { portfolioId == PORTFOLIO_ID && transactionId == 71L }

    var createdTrade: TradeWriteDto? = null

    override suspend fun createTrade(portfolioId: Long, body: TradeWriteDto): TradeDto {
        if (portfolioId != PORTFOLIO_ID) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "portfolio_not_found",
                "Portfolio not found"
            )
        }
        if (body.type == "DEPOSIT" && body.fundingSource == "PORTFOLIO") {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "validation_failed",
                "Deposits cannot be funded by the portfolio cash"
            )
        }
        createdTrade = body
        return sampleTrade()
    }

    override suspend fun updateTrade(
        portfolioId: Long,
        transactionId: Long,
        body: TradeWriteDto
    ): TradeDto {
        if (portfolioId != PORTFOLIO_ID || transactionId != 71L) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "trade_not_found",
                "Trade not found"
            )
        }
        createdTrade = body
        if (tradeKind(body.type) != tradeKind(sampleTrade().type)) {
            throw ApiException(
                HttpStatusCode.UnprocessableEntity,
                "unsupported_trade_change",
                "Changing the kind of an operation is not supported",
                mapOf("type" to "Must keep the current kind")
            )
        }
        return sampleTrade()
    }

    override suspend fun createCategory(body: CategoryWriteDto) =
        CategoryDto(8, body.parentId, body.label ?: "Category", 1, body.color, body.type)

    override suspend fun updateCategory(id: Long, body: CategoryWriteDto) =
        CategoryDto(id, null, body.label ?: "Category", 1, body.color, body.type)

    var deletedCategory: Pair<Long, Long?>? = null

    override suspend fun deleteCategory(id: Long, remapTo: Long?): Boolean {
        deletedCategory = id to remapTo
        if (id == 2L && remapTo == null) {
            throw ApiException(
                HttpStatusCode.Conflict,
                "category_in_use",
                "The category has movements"
            )
        }
        return id in setOf(1L, 2L)
    }

    override suspend fun createMethod(body: MethodWriteDto) =
        MethodDto(4, body.label ?: "Method", body.isNumbered ?: false, body.type ?: 0, emptyList())

    override suspend fun updateMethod(id: Long, body: MethodWriteDto): MethodDto {
        if (id != 4L) {
            throw ApiException(HttpStatusCode.NotFound, "method_not_found", "Method not found")
        }
        return MethodDto(id, body.label ?: "Method", false, body.type ?: 0, emptyList())
    }

    override suspend fun deleteMethod(id: Long) = id == 4L

    override suspend fun createTag(body: TagWriteDto) =
        TagDto(5, body.label ?: "Tag", null)

    override suspend fun updateTag(id: Long, body: TagWriteDto): TagDto {
        if (id != 5L) {
            throw ApiException(HttpStatusCode.NotFound, "tag_not_found", "Tag not found")
        }
        return TagDto(id, body.label ?: "Tag", null)
    }

    override suspend fun deleteTag(id: Long) = id == 5L

    override suspend fun currencies(): List<CurrencyDto> = listOf(
        CurrencyDto("EUR", "Euro", "€", 2, "FIAT", null),
        CurrencyDto("AAPL", "Apple Inc.", "AAPL", 4, "SECURITY", 0.05)
    )

    override suspend fun createCurrency(body: CurrencyWriteDto) =
        CurrencyDto(
            body.code ?: "X",
            body.label,
            body.symbol ?: body.code ?: "X",
            body.fractionDigits ?: 2,
            body.commodityType ?: "FIAT",
            null
        )

    override suspend fun updateCurrency(code: String, body: CurrencyWriteDto): CurrencyDto {
        if (code.uppercase() !in setOf("EUR", "AAPL")) {
            throw ApiException(
                HttpStatusCode.NotFound,
                "currency_not_found",
                "Currency not found"
            )
        }
        return CurrencyDto(
            code,
            body.label,
            body.symbol ?: code,
            body.fractionDigits ?: 2,
            body.commodityType ?: "FIAT",
            null
        )
    }

    override suspend fun deleteCurrency(code: String): Boolean {
        if (code.uppercase() == "EUR") {
            throw ApiException(
                HttpStatusCode.Conflict,
                "currency_still_used",
                "The currency is still used"
            )
        }
        return code.uppercase() == "AAPL"
    }

    override suspend fun prices(commodity: String): List<PriceDto> = listOf(
        PriceDto(commodity, "EUR", "2026-11-19", 5.0, "USER")
    )

    override suspend fun savePrice(body: PriceWriteDto) = PriceDto(
        body.commodity ?: "AAPL",
        "EUR",
        body.date ?: "2026-11-20",
        body.value ?: 1.0,
        "USER"
    )

    override suspend fun deletePrice(commodity: String, date: String) =
        date != "2026-11-20"
}

private const val PORTFOLIO_ID = 7L

private fun tradeKind(type: String?): String = when (type) {
    "BUY", "SELL" -> "ASSET"
    "DEPOSIT", "WITHDRAW" -> "CASH"
    else -> "TRANSFER"
}

private fun samplePortfolio() = AccountDto(
    id = PORTFOLIO_ID,
    label = "Joint",
    type = "6",
    typeName = "INVESTMENT",
    currency = "EUR",
    fractionDigits = 2,
    openingBalanceMinor = 0,
    currentBalanceMinor = 25000,
    totalMinor = 25000,
    incomeMinor = 0,
    expensesMinor = 0,
    excludeFromTotals = false,
    sealed = false,
    color = 0,
    parentId = null,
    portfolioRole = "CONTAINER",
    dynamicExchangeRates = true,
    valuationMinor = 37500
)

private fun samplePortfolioAssets() = PortfolioAssetsDto(
    portfolioId = PORTFOLIO_ID,
    label = "Joint",
    currency = "EUR",
    fractionDigits = 2,
    cashAccountId = 9,
    cashMinor = 25000,
    valuationMinor = 37500,
    assets = listOf(
        AssetDto(
            id = 10,
            label = "Apple Inc.",
            symbol = "AAPL",
            fractionDigits = 4,
            quantityMinor = 100000,
            priceMinor = 0.5,
            valuationMinor = 12500
        )
    )
)

private fun sampleTrade() = TradeDto(
    id = 71,
    type = "BUY",
    accountId = PORTFOLIO_ID,
    currency = "EUR",
    date = "2026-11-17",
    time = null,
    comment = "",
    assetSymbol = "AAPL",
    fractionDigits = 4,
    quantityMinor = 100000,
    price = "50.0",
    principalMinor = 500000,
    feeMinor = 100,
    peerAccountId = 1,
    peerAccountLabel = "Everyday"
)

private fun sampleTransaction() = TransactionDto(
    id = 1,
    kind = "SIMPLE",
    accountId = 1,
    amountMinor = -1234,
    currency = "EUR",
    fractionDigits = 2,
    date = "2026-11-17",
    time = null,
    valueDate = "2026-11-17",
    payee = EntityRef(1, "Mercadona"),
    category = CategoryRef(2, "Groceries", "Food > Groceries"),
    tags = emptyList(),
    comment = "",
    method = null,
    referenceNumber = null,
    crStatus = "UNRECONCILED",
    transferPeerId = null,
    splitParts = null
)

private fun sampleTransfer() = TransactionDto(
    id = 2,
    kind = "TRANSFER",
    accountId = 1,
    amountMinor = -5000,
    currency = "EUR",
    fractionDigits = 2,
    date = "2026-11-17",
    time = null,
    valueDate = "2026-11-17",
    payee = null,
    category = null,
    tags = emptyList(),
    comment = "Transfer",
    method = null,
    referenceNumber = null,
    crStatus = "UNRECONCILED",
    transferPeerId = 3,
    transferAccountId = 2,
    splitParts = null
)

private fun sampleSplit() = TransactionDto(
    id = 3,
    kind = "SPLIT",
    accountId = 1,
    amountMinor = -10000,
    currency = "EUR",
    fractionDigits = 2,
    date = "2026-11-17",
    time = null,
    valueDate = "2026-11-17",
    payee = EntityRef(1, "Mercadona"),
    category = null,
    tags = emptyList(),
    comment = "",
    method = null,
    referenceNumber = null,
    crStatus = "UNRECONCILED",
    transferPeerId = null,
    transferAccountId = null,
    splitParts = listOf(
        SplitPartDto(
            id = 31,
            amountMinor = -10000,
            payee = null,
            category = CategoryRef(2, "Groceries", "Food > Groceries"),
            tags = emptyList(),
            comment = "",
            method = null,
            referenceNumber = null,
            transferPeerId = null,
            transferAccountId = null
        )
    )
)

private fun sampleAccount(label: String = "Everyday") = AccountDto(
    id = 1,
    label = label,
    type = "2",
    typeName = "BANK",
    currency = "EUR",
    fractionDigits = 2,
    openingBalanceMinor = 0,
    currentBalanceMinor = 10000,
    totalMinor = 10000,
    incomeMinor = 5000,
    expensesMinor = -1000,
    excludeFromTotals = false,
    sealed = false,
    color = 0,
    parentId = null
)

private fun sampleBudget() = BudgetDto(
    id = 1,
    accountId = 1,
    title = "Groceries",
    description = null,
    currency = "EUR",
    fractionDigits = 2,
    grouping = "MONTH",
    color = 0,
    start = null,
    end = null,
    accountName = "Everyday",
    isDefault = false,
    uuid = "budget-uuid",
    allocationMinor = 40000,
    criteria = BudgetCriteriaDto(categoryIds = listOf(2, 5), statuses = listOf("CLEARED"))
)

private fun sampleBudgetProgress() = BudgetProgressDto(
    budgetId = 1,
    accountId = 1,
    title = "Groceries",
    currency = "EUR",
    fractionDigits = 2,
    grouping = "MONTH",
    periodYear = 2026,
    periodSecond = 10,
    periodStart = "2026-11-01",
    periodEnd = "2026-11-30",
    periodDescription = "November 2026",
    allocatedMinor = 40000,
    spentMinor = 31200,
    remainingMinor = 8800,
    totalDays = 30,
    currentDay = 17
)

private fun sampleBudgetBreakdown() = BudgetBreakdownDto(
    budgetId = 1,
    accountId = 1,
    title = "Groceries",
    currency = "EUR",
    fractionDigits = 2,
    grouping = "MONTH",
    periodYear = 2026,
    periodSecond = 10,
    periodDescription = "November 2026",
    periodStart = "2026-11-01",
    periodEnd = "2026-11-30",
    totalAllocatedMinor = 36000,
    totalSpentMinor = 15123,
    operationCount = 12,
    categories = listOf(
        BudgetBreakdownCategoryDto(
            categoryId = 33,
            label = "Supermercado",
            level = 2,
            parentId = 25,
            allocatedMinor = 0,
            spentMinor = 13224,
            rolloverPreviousMinor = 0,
            rolloverNextMinor = 0
        ),
        BudgetBreakdownCategoryDto(
            categoryId = 169,
            label = "Utiles",
            level = 1,
            parentId = null,
            allocatedMinor = 0,
            spentMinor = 1899,
            rolloverPreviousMinor = 0,
            rolloverNextMinor = 0
        )
    )
)
