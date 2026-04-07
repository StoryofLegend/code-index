Feature: Signup
  As a visitor
  I want to register a new account
  So that I can use the platform with my own session

  Scenario: Registration with valid data
    Given I navigate to the registration page
    When I enter a valid email and a compliant password
    And I click the "Registrati" button
    Then I should be authenticated
    And I should be redirected to the homepage

  Scenario: Registration with an already used email
    Given I navigate to the registration page
    And an account already exists with a given email
    When I enter an already used email and a compliant password
    And I click the "Registrati" button
    Then I should see an email already used error message
