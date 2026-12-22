# About

## The maker
I’m Miguel Tavares, a UX/UI designer living in Porto and working at [Metyis](https://metyis.com). I’m in my forties, and I like taking notes and making lists since elementary school.

## Why it exists
Over the years, I tried *many* notes apps, from the most popular to the really niche ones. 

I liked the thinking behind them almost as much as actually using them. That’s [a dangerous condition](https://www.outlinersoftware.com/topics/viewt/17/0/crimp-defined). I accumulated so many opinions, preferences and ideas, that at some point no existing app would satisfy me.

I’ve dreamed of building my own for a long time. Decades, actually. I wanted to take what I loved in each of the existing apps, add my own ideas, and build the Perfect™ knowledge management system.

That’s what Aleph is becoming *for me* now. Sharing it with others is just a natural step: someone may appreciate it as much as I do; and [feedback](https://macedotavares.github.io/aleph/open-source) from other users will help make it better.

## How I’m building it
I couldn’t code an app to save my life. I did write a few nifty automations in Python, Bash and JavaScript over the years, but something like Aleph was beyond my capabilities. Until Claude Code came along, that is.

My stance on the 2020s generation of AI is a mixed bag[^1], but in the end it came down to whether I’d build *anything* at all using AI, or pass on the opportunity.

> So, this is just AI slop?

Well, I hope not.

It’s been 9 months now (ha! funny that), so it’s very far from a one-shot prompted app at least.

I spent several weeks writing the spec document before I even fired up Claude. Then I hit a few walls, including a very costly false start with Tauri. Since then, every change has gone through the same loop. I describe what I want, and Claude Code writes a plan. I review the plan before Claude Code builds it, and then a stack of automatic checks, along with my own testing, decides whether it needs more work.

As of 20 December 2026, the loop had produced these numbers. I counted them from the git history, the test files, the project's backlog and Claude Code's own transcripts of what I typed.

- **3,600+ commits**, made on 117 different days since 12 March. Of those, 964 are fixes, 778 are features and 156 are performance work.
- **At least 3,000 prompts** that I typed myself. Claude Code keeps transcripts for only part of the project, so the true number is higher.
- **238 planning documents**, written before any of the code they cover.
- **619 unit-test files holding about 5,900 tests**, and **326 end-to-end test files holding about 1,370 tests** that open the real app and use it as a person would.
- **192,000 lines of test code beside 225,000 lines of app code**: 85 lines of tests for every 100 lines of the app.
- **1,405 backlog items filed**, with 543 bugs fixed, 417 improvements and 115 features shipped.
- **Checks on every commit.** Before a change is accepted, automatic checks look for code that breaks the project's rules, code that nothing uses, code copied from elsewhere, and parts that depend on each other the wrong way. A ratchet refuses any commit that makes one of those counts worse, and speed is measured on workspaces of 100,000 nodes and more.

None of this proves the code is good. I’m just taking Claude’s word for it. It does show, however, that the code is planned, tested, and used: **I run Aleph on my own notes every day**, and the code is [public](https://macedotavares.github.io/aleph/open-source), so you can read it, judge, and **improve it**.

## Get in touch

I’m not big on social media. You can find me on [Mastodon](https://pkm.social/@migueltavares), though. Or write to miguel at tavar dot es.

[^1]: I abhor the hype, the false promises, the fear mongering, the copyright violations; I worry that society and the economy are becoming its hostages, I fear the environmental impact of its uncontrolled growth (the list goes on). But I also find the technology fascinating and impressive, and I see a lot of valid use cases.
