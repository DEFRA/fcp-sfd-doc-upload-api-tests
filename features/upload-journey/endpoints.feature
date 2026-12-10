Feature: Read endpoints and service health

  @smoke @internal-url
  Scenario: Health endpoint returns 200 without a token
    When I send a GET request to "/health" without an auth token
    Then the response status should be 200

  @metadata
  Scenario Outline: Metadata endpoint rejects a malformed SBI: <case>
    When I send a GET request to "/api/v1/metadata/sbi/<sbi>"
    Then the response status should be 400
    And the response should be a 400 "Bad Request" error with message 'Invalid SBI format'

    Examples:
      | case           | sbi        |
      | eight digits   | 12345678   |
      | ten digits     | 1234567890 |
      | non numeric    | abcdefghi  |

  @metadata
  Scenario: Metadata endpoint returns 404 for an SBI with no documents
    When I send a GET request to "/api/v1/metadata/sbi/999999999"
    Then the response status should be 404
    And the response should be a 404 "Not Found" error with message 'No documents found'

  @metadata
  Scenario Outline: Metadata endpoint rejects an invalid query: <case>
    When I send a GET request to "/api/v1/metadata/sbi/${TEST_USER_SBI}?<query>"
    Then the response status should be 400
    And the response should be a 400 "Bad Request" error with message '<message>'

    Examples:
      | case                      | query                          | message                                        |
      | page size of 0            | pageSize=0                     | "pageSize" must be greater than or equal to 1  |
      | page size over 200        | pageSize=201                   | "pageSize" must be less than or equal to 200   |
      | page size not a number    | pageSize=abc                   | "pageSize" must be a number                    |
      | cursor too short          | after=abc123                   | "after" length must be 24 characters long      |
      | cursor not hexadecimal    | after=zzzzzzzzzzzzzzzzzzzzzzzz | "after" must only contain hexadecimal characters |
      | unknown query parameter   | foo=bar                        | "foo" is not allowed                           |

  # The metadata scenarios that read ${TEST_USER_SBI} rely on that shared SBI already
  # holding records (at least 4 for the paging scenario). They do not create their own.
  @metadata
  Scenario: Metadata endpoint accepts the largest page size of 200
    When I send a GET request to "/api/v1/metadata/sbi/${TEST_USER_SBI}?pageSize=200"
    Then the response status should be 200
    And the response should be a metadata page of size 200

  @metadata
  Scenario: Metadata pages run newest first and return only the record fields
    When I send a GET request to "/api/v1/metadata/sbi/${TEST_USER_SBI}?pageSize=3"
    Then the response status should be 200
    And the response should be a metadata page of size 3
    And each metadata record should have exactly the keys "_id, metadata, file"
    And each metadata record should be for the requested SBI
    And the metadata records should be ordered newest first
    When I request the next metadata page
    Then the response status should be 200
    And the response should be a metadata page of size 3
    And the metadata records should be ordered newest first
    And every metadata record should be older than the previous page

  # The zero cursor is older than any record, so it reads past the end of the data.
  # Without a cursor an SBI with no records gives 404; with one, the end is an empty page.
  @metadata
  Scenario: Metadata endpoint returns an empty page for a cursor past the oldest record
    When I send a GET request to "/api/v1/metadata/sbi/${TEST_USER_SBI}?after=000000000000000000000000"
    Then the response status should be 200
    And the response should be an empty metadata page of size 100

  @metadata
  Scenario: Metadata responses carry the security headers
    When I send a GET request to "/api/v1/metadata/sbi/${TEST_USER_SBI}?pageSize=1"
    Then the response status should be 200
    And the response header "Strict-Transport-Security" should be "max-age=31536000; includeSubDomains"
    And the response header "X-Content-Type-Options" should be "nosniff"
    And the response header "X-Frame-Options" should be "DENY"

  @edge-cases
  Scenario Outline: Blob endpoint rejects a fileId that is not a UUID v4: <case>
    When I send a GET request to "/api/v1/blob/<fileId>"
    Then the response status should be 400
    And the response should be a 400 "Bad Request" error with message 'The "id" field must be a valid UUID v4.'

    Examples:
      | case        | fileId                               |
      | not a UUID  | not-a-uuid                           |
      | UUID v1     | a8098c1a-f86e-11da-bd1a-00112444be1e |