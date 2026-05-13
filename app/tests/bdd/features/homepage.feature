Feature: Homepage
  As a visitor
  I want to open the homepage
  So that I can see the application

  Scenario: Homepage loads with the correct title and heading
    Given I navigate to the homepage
    Then the page title should contain "code-index"
    And the main heading should be "code-index"

  Scenario: Authenticated homepage shows logout and logged-in message
    Given I am an authenticated user
    And I navigate to the homepage
    Then I should see the authenticated homepage message
    And I should see the logout button in the header
    When I click the "Logout" button in the header
    Then I should be unauthenticated
    And I should see the authenticate button in the header
