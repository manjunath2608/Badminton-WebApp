import XCTest

final class WorkspaceSwitchTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")

    private func screenshot(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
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
    }
}
