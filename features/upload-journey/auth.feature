Feature: Authentication on protected endpoints

  # The initiate, status and metadata routes sit behind the public API gateway, which has
  # its own Cognito authoriser. From a laptop it rejects these requests first, with a
  # generic message. So each one has two scenarios: a 401 check that runs anywhere, and
  # a check of the service's own message that needs the internal URL (CDP only).

  @auth @smoke
  Scenario: Initiate rejects a request with no token
    Given I have no auth token
    When I attempt to initiate an upload session
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Initiate gives the service message for a request with no token
    Given I have no auth token
    When I attempt to initiate an upload session
    Then the auth response should be a 401 Unauthorized error with message "Missing authentication"

  @auth
  Scenario: Initiate rejects a request with an invalid token
    Given I have an invalid auth token
    When I attempt to initiate an upload session
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Initiate gives the service message for an invalid token
    Given I have an invalid auth token
    When I attempt to initiate an upload session
    Then the auth response should be a 401 Unauthorized error with message "Invalid token structure"

  @auth
  Scenario: Blob endpoint rejects a real token with a tampered signature
    Given I have an auth token with a tampered signature
    When I attempt to retrieve a blob for a fake file id
    Then the auth response should be a 401 Unauthorized error with message "Invalid token signature"

  @auth
  Scenario: Blob endpoint rejects a token issued by another Cognito user pool
    Given I have an auth token from another Cognito user pool signed with an untrusted key
    When I attempt to retrieve a blob for a fake file id
    Then the auth response should be a 401 Unauthorized error with message "Token payload iss value not allowed"

  @auth
  Scenario: Status endpoint rejects a request with no token
    Given I have no auth token
    When I attempt to check the status of a fake upload
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Status endpoint gives the service message for a request with no token
    Given I have no auth token
    When I attempt to check the status of a fake upload
    Then the auth response should be a 401 Unauthorized error with message "Missing authentication"

  @auth
  Scenario: Blob endpoint rejects a request with no token
    Given I have no auth token
    When I attempt to retrieve a blob for a fake file id
    Then the auth response should be a 401 Unauthorized error with message "Missing authentication"

  @auth
  Scenario: Initiate rejects a request using the Basic authorisation scheme
    When I attempt to initiate an upload session with Basic credentials
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Initiate gives the service message for the Basic authorisation scheme
    When I attempt to initiate an upload session with Basic credentials
    Then the auth response should be a 401 Unauthorized error with message "Missing authentication"

  @auth
  Scenario: Initiate rejects a request with an empty Bearer token
    When I attempt to initiate an upload session with the Authorization header "Bearer "
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Initiate gives the service message for an empty Bearer token
    When I attempt to initiate an upload session with the Authorization header "Bearer "
    Then the auth response should be a 401 Unauthorized error with message "Bad HTTP authentication header format"

  @auth
  Scenario: Metadata endpoint rejects a request with no token
    When I send a GET request to "/api/v1/metadata/sbi/123456789" without an auth token
    Then the auth response should be a 401 rejection

  @auth @internal-url
  Scenario: Metadata endpoint gives the service message for a request with no token
    When I send a GET request to "/api/v1/metadata/sbi/123456789" without an auth token
    Then the auth response should be a 401 Unauthorized error with message "Missing authentication"

  @auth
  Scenario Outline: A client not on the allowlist cannot access the <route> route
    Given I have a token for a client not on the allowlist
    When I request the "<route>" route
    Then the response status should be 403

    Examples:
      | route    |
      | blob     |
      | metadata |

  @auth
  Scenario Outline: A 51-character request id is rejected on the <route> route with <authentication>
    Given I use "<authentication>" authentication
    And I set the x-cdp-request-id header to 51 characters
    When I request the "<route>" route
    Then the response status should be 400

    Examples:
      | route    | authentication |
      | blob     | token          |
      | metadata | token          |
      | blob     | no token       |
      | metadata | no token       |

  @auth
  Scenario: A 50-character request id works on blob and metadata routes with a token
    Given I initiate an upload session with valid metadata
    When I upload a real PDF file to the CDP Uploader
    And I poll the status endpoint until the upload completes
    Then the upload status should be "success"
    And the response should contain the correct file metadata
    And I set the x-cdp-request-id header to 50 characters
    When I request the "blob" route
    Then the response status should be 200
    When I request the "metadata" route
    Then the response status should be 200

  @auth
  Scenario Outline: A 50-character request id without a token receives 401 on the <route> route
    Given I use "no token" authentication
    And I set the x-cdp-request-id header to 50 characters
    When I request the "<route>" route
    Then the response status should be 401

    Examples:
      | route    |
      | blob     |
      | metadata |

  @auth @callback @internal-url
  Scenario: Callback endpoint accepts a request with no token
    Given a valid callback payload with a single complete file
    When the callback payload is posted to the object processor without an auth token
    Then the callback response status should be 201
    And the callback response should confirm metadata was created
