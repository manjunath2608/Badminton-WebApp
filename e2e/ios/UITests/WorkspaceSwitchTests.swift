import XCTest

final class WorkspaceSwitchTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")

    private func screenshot(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }

    func testClubAdminLandsOnWeeklyAndCanCreateRegularSession() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/?edit-fixture=1&role=admin#/")!)
        let web = safari.webViews.firstMatch
        let newSession = web.buttons["New session"].firstMatch
        XCTAssertTrue(newSession.waitForExistence(timeout: 45))
        newSession.tap()
        let custom = web.buttons["Custom date and time"].firstMatch
        XCTAssertTrue(custom.waitForExistence(timeout: 15))
        custom.tap()
        XCTAssertTrue(web.descendants(matching: .any)["Session date"].firstMatch.exists)
        let friday = web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Friday' AND label CONTAINS '18:00'")).firstMatch
        friday.tap()
        let reuse = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Use previous courts'")).firstMatch
        XCTAssertTrue(reuse.waitForExistence(timeout: 15))
        reuse.tap()
        screenshot("Friday session booking")
        web.buttons["Create session"].firstMatch.tap()
        let closed = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: custom)
        wait(for: [closed], timeout: 15)
    }

    func testTapPlayerSuggestionWithKeyboardOpen() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/?edit-fixture&picker-fixture#/weekly/manage")!)
        let web = safari.webViews.firstMatch
        let add = web.buttons["Add players"].firstMatch
        XCTAssertTrue(add.waitForExistence(timeout: 45))
        add.tap()
        let field = web.textFields["Find or create a player"].firstMatch
        field.tap()
        field.typeText("Alex")
        let candidate = web.descendants(matching: .any)["Alexander"].firstMatch
        XCTAssertTrue(candidate.waitForExistence(timeout: 10))
        candidate.tap()
        XCTAssertTrue(web.buttons["Deselect Alexander"].firstMatch.waitForExistence(timeout: 10))
        web.buttons["Add Alexander to roster"].firstMatch.tap()
        XCTAssertTrue(web.staticTexts["1 player added to the roster."].firstMatch.waitForExistence(timeout: 15))
    }

    func testPaidRemovalOffersRefundOrPrepaid() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/?edit-fixture&settlement-fixture#/weekly/manage")!)
        let web = safari.webViews.firstMatch
        let paid = web.descendants(matching: .any)["Paid 1"].firstMatch
        XCTAssertTrue(paid.waitForExistence(timeout: 45))
        paid.tap()
        let cancel = web.buttons["Cancel booking for Roster 01"].firstMatch
        cancel.tap()
        XCTAssertTrue(web.buttons["Refund"].firstMatch.waitForExistence(timeout: 10))
        let reason = web.descendants(matching: .any)["User cancellation"].firstMatch
        XCTAssertTrue(reason.waitForExistence(timeout: 10))
        reason.tap()
        let credit = web.buttons["Add to prepaid"].firstMatch
        XCTAssertTrue(credit.isHittable)
        screenshot("Paid player removal")
        credit.tap()
        XCTAssertTrue(web.staticTexts.matching(NSPredicate(format: "label CONTAINS 'added to prepaid'")).firstMatch.waitForExistence(timeout: 15))
    }

    func testScrollThroughSessionRoster() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/#/weekly/manage")!)
        let web = safari.webViews.firstMatch
        let player = web.staticTexts["Roster 01"].firstMatch
        XCTAssertTrue(player.waitForExistence(timeout: 45))
        player.tap()
        let point = player.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let start = point.withOffset(CGVector(dx: 0, dy: 110))
        let last = web.staticTexts["Roster 16"].firstMatch
        for _ in 0..<6 {
            if last.isHittable { break }
            start.press(forDuration: 0.05, thenDragTo: point)
        }
        XCTAssertTrue(last.isHittable, safari.debugDescription)
    }

    func testExploreOrganizerSessionStatistics() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/?role=admin#/")!)
        let web = safari.webViews.firstMatch
        let statistics = web.buttons["Statistics"].firstMatch
        XCTAssertTrue(statistics.waitForExistence(timeout: 45), safari.debugDescription)
        statistics.tap()
        // Safari can expose a pressed HTML button as a native switch.
        let filters = web.otherElements["Sessions to analyse"].firstMatch.descendants(matching: .any)
        XCTAssertTrue(filters["Last 20"].firstMatch.waitForExistence(timeout: 15), safari.debugDescription)
        let defaultScope = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '10 completed sessions'")).firstMatch
        XCTAssertTrue(defaultScope.waitForExistence(timeout: 15))
        screenshot("Session insights")
        filters["Last 8"].firstMatch.tap()
        let scope = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '8 completed sessions'")).firstMatch
        XCTAssertTrue(scope.waitForExistence(timeout: 10))
        filters["Upcoming"].firstMatch.tap()
        XCTAssertTrue(web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '1 upcoming or ongoing session'")).firstMatch.waitForExistence(timeout: 10))
        // Safari exposes these dialog triggers as accessibility elements of type Other.
        let totals = web.otherElements["Player totals"].firstMatch.descendants(matching: .any)
        let players = totals.matching(NSPredicate(format: "label BEGINSWITH 'Distinct players'")).firstMatch
        XCTAssertTrue(players.waitForExistence(timeout: 10))
        players.tap()
        let close = web.buttons["Close dialog"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 10))
        close.tap()
        let views = web.otherElements["Statistics views"].firstMatch.descendants(matching: .any)
        views["Active players"].firstMatch.tap()
        XCTAssertTrue(web.textFields["Find active player"].firstMatch.waitForExistence(timeout: 10))
    }

    func testOwnerCanSwitchWorkspaces() throws {
        continueAfterFailure = false
        safari.open(URL(string: "http://127.0.0.1:4179/#/weekly/manage")!)
        let web = safari.webViews.firstMatch
        let tournaments = web.buttons["Tournaments"].firstMatch
        let weekly = web.buttons["Weekly badminton"].firstMatch
        let schedule = web.buttons["Schedule"].firstMatch
        let newTournament = web.buttons["Create tournament"].firstMatch
        XCTAssertTrue(schedule.waitForExistence(timeout: 45), safari.debugDescription)
        let original = tournaments.frame

        for _ in 0..<2 {
            screenshot("Weekly schedule")
            XCTAssertTrue(tournaments.isHittable)
            XCTAssertGreaterThanOrEqual(tournaments.frame.height, 44)
            tournaments.tap()
            XCTAssertTrue(newTournament.waitForExistence(timeout: 15), safari.debugDescription)
            XCTAssertTrue(weekly.isHittable)
            XCTAssertGreaterThanOrEqual(weekly.frame.height, 44)
            XCTAssertEqual(tournaments.frame.minX, original.minX, accuracy: 2)
            XCTAssertEqual(tournaments.frame.minY, original.minY, accuracy: 2)
            screenshot("Tournaments")
            web.swipeUp()
            XCTAssertTrue(weekly.isHittable)
            weekly.tap()
            XCTAssertTrue(schedule.waitForExistence(timeout: 15), safari.debugDescription)
            XCTAssertTrue(tournaments.isHittable)
        }

        safari.open(URL(string: "http://127.0.0.1:4179/#/weekly")!)
        XCTAssertTrue(web.buttons["Share group link"].firstMatch.waitForExistence(timeout: 15))
        let hidden = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: tournaments)
        wait(for: [hidden], timeout: 15)
        XCTAssertFalse(weekly.exists)
        XCTAssertFalse(web.buttons["Statistics"].exists)
    }
}
