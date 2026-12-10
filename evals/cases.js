// Eval cases for /api/reflect. Every person, firm and figure here is fictional.
//
// thin: true  -> the dump has almost nothing in it; Vouch should return fewer
//                themes rather than pad (see INTERPRETATION DISCIPLINE in prompts.js).
// feedback: false -> no feedback in the dump; feedback_decoded.raw should be null.

module.exports = [
  {
    name: 'consulting',
    industry: 'Consulting',
    thin: false,
    feedback: true,
    dump: `Dana Whitfield, Senior Consultant, strategy practice. FY25 notes for my review.

ENGAGEMENTS
- Regional grocer cost transformation, 14 weeks. I owned the procurement workstream. Built the supplier baseline across 212 vendors and found 9.4M in addressable savings. Client CFO signed off on 6.1M of it in the steering committee on March 12.
- Health system post-merger integration, 10 weeks. Ran the day-one readiness tracker for 7 functions. Zero critical issues on day one.
- Wrote 3 sections of the proposal for the logistics client. We won it, 1.8M in fees.

OTHER THINGS I DID
- Staffing coordinator for the office analyst pool since September. I match 22 analysts to case teams every Monday.
- Ran the summer associate training, 4 sessions.
- Took notes and sent follow-ups for every steering committee on both engagements.
- Organized the practice offsite for 60 people.

FEEDBACK
From my engagement manager, mid-year: "Dana is a reliable pair of hands and the team leans on her. She needs to show more presence with senior clients before we can talk about manager."
From the partner on the grocer case: "Strong analytics."

Utilization for the year was 91 percent. Target was 80.`,
  },
  {
    name: 'banking',
    industry: 'Investment banking',
    thin: false,
    feedback: true,
    dump: `Marcus Oyelaran. Associate, year 3, industrials coverage group. Prep for year-end comp and promote discussion.

DEALS
- Sell-side of a packaging company to a sponsor. 640M enterprise value. I ran the model and the data room, managed 2 analysts. Closed in October.
- Buy-side advisory for a building products client, 310M. I built the accretion/dilution analysis and the comps. The deal died in diligence in June.
- 11 pitch books this year. 3 turned into mandates.

WHAT ELSE
- I run recruiting for the group at two schools. 9 campus trips, 40 first-round interviews.
- I review every analyst model in the group before it goes to a VP. Roughly 5 hours a week.
- I keep the group's deal tracker and send the Monday pipeline email to the group head.

REVIEW COMMENTS
VP on the packaging deal: "Marcus was the engine on this. Best associate model I have seen in a while."
MD: "Great technical skills. I would like to see him develop more of a commercial voice with clients. Not sure he is on the VP timeline yet."
Last year's review also said: "should work on commercial instincts."`,
  },
  {
    name: 'clinical',
    industry: 'Healthcare / clinical',
    thin: false,
    feedback: true,
    dump: `Priya Raman, RN, charge nurse on a 28-bed medical-surgical unit. Notes for my annual evaluation and the nurse manager opening.

THIS YEAR
- Led the unit's fall-prevention project. Falls went from 19 last year to 8 this year. I wrote the hourly rounding checklist and trained 34 staff on it.
- Precepted 6 new graduate nurses. All 6 are still on the unit.
- Covered charge on 112 shifts.
- Presented our falls results at the hospital quality council in May.
- Central line infections on the unit: 0 for 14 months.

THINGS NOBODY ASKED ME TO DO BUT I DO
- I build the staffing schedule every 6 weeks. It takes me about 10 hours each time, mostly at home.
- I run the unit's skills fair.
- I am the person people text when someone calls out.

FEEDBACK
From my manager's evaluation: "Priya is the heart of this unit. She should consider getting more exposure to the business side before pursuing leadership roles."
From a physician: "The best charge nurse in the building."

Patient experience score for nurse communication on our unit went from 71 to 79.`,
  },
  {
    name: 'thin',
    industry: 'Education',
    thin: true,
    feedback: false,
    dump: `I teach 8th grade science. This year went fine. I ran the science fair again and helped with the yearbook. Thinking about what is next for me.`,
  },
];
