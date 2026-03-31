Feature: Homepage
  As a visitor
  I want to open the homepage
  So that I can see the application

  Scenario: Homepage loads with the correct title and heading
    Given I navigate to the homepage
    Then the page title should contain "code-index"
    And the main heading should be "code-index"
