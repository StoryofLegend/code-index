Feature: Login
  As a registered user
  I want to log in with my credentials
  So that I can access my personal dashboard

  Scenario: Login with valid credentials
    Given I am a registered user
    And I navigate to the login page
    When I enter valid login credentials
    And I submit the login form
    Then I should be authenticated after login
    And I should be redirected to the homepage after login
    And I should see the authenticated homepage message

  Scenario: Login with invalid credentials
    Given I navigate to the login page
    When I enter invalid login credentials
    And I submit the login form
    Then I should see a login error message
    And I should remain on the login page
