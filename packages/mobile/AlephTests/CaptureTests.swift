import Testing
@testable import Aleph

// The capture sheet's text: `#words` become tags in Org's form, the rest stays as typed.

@Test func hashWordsBecomeTagsInOrgsForm() {
    let typed = TypedCapture("Call Ana about the frame #Ideia #para_ler #ideia")
    #expect(typed.content == "Call Ana about the frame")
    #expect(typed.tags == ["ideia", "para_ler"])
}

@Test func aTagCanSitAnywhereInTheText() {
    let typed = TypedCapture("#tarefa rever propostas da zitec")
    #expect(typed.content == "rever propostas da zitec")
    #expect(typed.tags == ["tarefa"])
}

@Test func aLoneHashOrAHashInsideAWordStaysText() {
    let typed = TypedCapture("issue # 12 and C#")
    #expect(typed.content == "issue # 12 and C#")
    #expect(typed.tags.isEmpty)
}

@Test func theCanonicalNameIsTheDesktops() {
    // `canonicalTagName` in packages/shared/src/tag-name.ts.
    #expect(TypedCapture.canonical("Reunião!") == "reunião")
    #expect(TypedCapture.canonical("a--b  c") == "a_b_c")
    #expect(TypedCapture.canonical("__x__") == "x")
    #expect(TypedCapture.canonical("q@3%") == "q@3%")
}
