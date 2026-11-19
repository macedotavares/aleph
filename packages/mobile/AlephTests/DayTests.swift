import Foundation
import Testing
@testable import Aleph

@Test func steppingCrossesMonthAndYearBoundaries() {
    #expect(DayMath.add(1, to: "2026-10-31") == "2026-11-01")
    #expect(DayMath.add(-1, to: "2026-11-01") == "2026-10-31")
    #expect(DayMath.add(1, to: "2026-12-31") == "2027-01-01")
    #expect(DayMath.add(-1, to: "2027-01-01") == "2026-12-31")
    #expect(DayMath.add(1, to: "2028-02-28") == "2028-02-29")
    #expect(DayMath.add(-10, to: "2026-03-05") == "2026-02-23")
}

@Test func steppingAroundDaylightSavingNeitherSkipsNorRepeats() {
    let lisbon = TimeZone(identifier: "Europe/Lisbon")!
    // Clocks go forward on 2026-03-29 and back on 2026-10-25.
    #expect(DayMath.add(1, to: "2026-03-28", in: lisbon) == "2026-03-29")
    #expect(DayMath.add(1, to: "2026-03-29", in: lisbon) == "2026-03-30")
    #expect(DayMath.add(-1, to: "2026-03-30", in: lisbon) == "2026-03-29")
    #expect(DayMath.add(1, to: "2026-10-24", in: lisbon) == "2026-10-25")
    #expect(DayMath.add(1, to: "2026-10-25", in: lisbon) == "2026-10-26")
    #expect(DayMath.add(-1, to: "2026-10-26", in: lisbon) == "2026-10-25")
}
