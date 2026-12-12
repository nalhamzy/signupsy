// Landing pages for the searches people actually make ("potluck sign up sheet" ...).
// Each one shows a live example built by the same parser the home page uses,
// so a visitor can start from it in one click. Keep every claim true to the product.

export const TEMPLATES = [
  {
    slug: 'potluck-sign-up-sheet',
    name: 'Potluck',
    h1: 'Free potluck sign-up sheet',
    title: 'Free Potluck Sign-Up Sheet: No Ads, No Accounts',
    desc: 'Make a potluck sign-up sheet in 20 seconds. Guests pick a dish from their phone with no account and no ads. Free.',
    example: 'Holiday potluck at my place Dec 20 for 16 people',
    intro: [
      'Type one line about your potluck and get a sheet with mains, sides, salads, desserts, drinks and the things people forget (ice, plates, napkins). The number of each scales with your head count.',
      'Share the link in your group chat. Guests tap a dish, type their name and they are done. Nobody has to make an account, and nobody sees ads.',
    ],
    tips: [
      'Plan about one main dish per 8 guests and one side per 6.',
      'Add a "Vegetarian dish" slot if anyone avoids meat. Type "vegetarian" in your line and it is added for you.',
      'Keep plates, cups and ice as their own slots. They are the things that get forgotten.',
      'Ask people to write what they are bringing in the note, so you do not end up with three potato salads.',
    ],
    faq: [
      ['Do my guests need an account?', 'No. They open the link, pick a dish and type their name.'],
      ['Can I change the dishes after I share it?', 'Yes. Your private edit link lets you add, rename or remove slots at any time. Slots that already have people keep them.'],
      ['Is it really free?', 'Yes. Making and sharing sheets is free and there are no ads on your sheet.'],
    ],
  },
  {
    slug: 'thanksgiving-potluck-sign-up-sheet',
    name: 'Thanksgiving / Friendsgiving',
    h1: 'Thanksgiving and Friendsgiving potluck sign-up sheet',
    title: 'Friendsgiving & Thanksgiving Potluck Sign-Up Sheet',
    desc: 'A ready Thanksgiving potluck list: turkey, stuffing, mashed potatoes, cranberry sauce, pies and sides. Share one link, guests pick a dish.',
    example: 'Friendsgiving potluck at my place for 12 people',
    intro: [
      'A Thanksgiving table has its own must-haves. This sheet starts with them: turkey or main, stuffing, mashed potatoes, cranberry sauce, pies, sides, bread, drinks, plates and ice.',
      'Already cooking the turkey yourself? Delete that slot before you share. Everything is editable.',
    ],
    tips: [
      'Put the turkey or main on the host. It drives the oven schedule.',
      'Plan one pie per 8 guests.',
      'Ask guests who bring hot dishes to note if they need oven time.',
    ],
    faq: [
      ['Can I add my own dishes?', 'Yes. Add as many slots as you like, up to 60, and set how many people can take each one.'],
      ['How do guests see who is bringing what?', 'Everyone with the link sees the live list, so nobody doubles up.'],
    ],
  },
  {
    slug: 'volunteer-sign-up-sheet',
    name: 'Volunteer shifts',
    h1: 'Free volunteer sign-up sheet with shifts',
    title: 'Free Volunteer Sign-Up Sheet with Shifts (No Ads)',
    desc: 'Turn "Saturday 9am to 1pm, 3 volunteers per shift" into a shift sheet in seconds. Volunteers sign up from the link, no account needed.',
    example: 'Food drive volunteers Saturday 9am to 1pm, 3 volunteers per shift',
    intro: [
      'Write your hours and how many helpers you need per shift. You get hourly (or two-hourly) shifts with the right number of spots each, ready to share.',
      'Volunteers see which shifts still need people, pick one, and add their name. You see everyone, with their contact details, on your private page and can download it as a spreadsheet.',
    ],
    tips: [
      'Keep shifts to 2 hours or less. Shorter shifts fill faster.',
      'Add separate "Set up" and "Clean up" slots. Type "setup" or "teardown" in your line to get them.',
      'Over-book by one person per shift for no-shows.',
    ],
    faq: [
      ['Can volunteers take more than one shift?', 'Yes. They sign up for each shift they want.'],
      ['Can I see volunteers\' phone numbers or emails?', 'If they add one, only you see it, on your private edit page and in the CSV download. It is never shown on the public sheet.'],
    ],
  },
  {
    slug: 'meal-train-sign-up',
    name: 'Meal train',
    h1: 'Free meal train sign-up',
    title: 'Free Meal Train Sign-Up Sheet for a Family in Need',
    desc: 'Organize meals for a new baby, surgery or loss. One dinner slot per day, friends sign up with a link, no account, no ads, free.',
    example: 'Meal train for the Garcias, new baby, dinners for 2 weeks starting Jan 5',
    intro: [
      'Say who it is for, when to start and for how long. You get one dinner slot per day, so the family gets a meal every night and never three on the same day.',
      'Put allergies, drop-off time and address details in the description. Friends add their name and what they are bringing.',
    ],
    tips: [
      'Write "every other day" if the family would rather not have a meal every night.',
      'Put allergies and favorite foods at the top of the description.',
      'Agree on a drop-off time window so the family can rest.',
      'Disposable containers mean nobody has to return dishes.',
    ],
    faq: [
      ['Can the family see the sheet?', 'Yes, share the link with them too. Only you, the organizer, see contact details.'],
      ['Can I extend the meal train?', 'Yes. Open your edit link and add more days.'],
    ],
  },
  {
    slug: 'snack-sign-up-sheet',
    name: 'Team snack schedule',
    h1: 'Team snack sign-up sheet',
    title: 'Team Snack Sign-Up Sheet for the Whole Season, Free',
    desc: 'One line, "soccer snacks every Saturday for 10 weeks", becomes a dated snack schedule. Parents pick a week from the link. Free, no ads.',
    example: 'Soccer team snacks every Saturday for 10 weeks',
    intro: [
      'Name the day and the number of weeks and get a dated schedule, one family per game. Parents claim their week from the group chat link.',
      'Changes happen. A parent can remove their own name from the same phone, and you can move anyone from your edit page.',
    ],
    tips: [
      'Post allergy rules in the description, for example "no nuts".',
      'Orange slices and water are the classic halftime snack. Say what you expect so the snack does not grow every week.',
    ],
    faq: [
      ['Does it work for other sports?', 'Yes: baseball, basketball, swim, dance, scouts. Name the sport in your line.'],
      ['Can I add drinks as a separate slot?', 'Yes. Add any slot you like on the next screen.'],
    ],
  },
  {
    slug: 'parent-teacher-conference-sign-up',
    name: 'Conference time slots',
    h1: 'Parent-teacher conference sign-up sheet',
    title: 'Parent-Teacher Conference Sign-Up Sheet, Free',
    desc: 'Make 10, 15 or 20 minute conference slots from one line. Families book one slot each from a link. No account, no ads.',
    example: 'Parent teacher conferences Dec 18 from 3 to 6pm, 15 minute slots',
    intro: [
      'Give the date, the hours and the length of each meeting. You get back-to-back slots with one spot each, so no slot is double-booked.',
      'Families pick a time from the link. Only you see their contact details.',
    ],
    tips: [
      'Leave a 5 minute gap every hour by deleting a slot. Conferences run over.',
      'Ask families to add their child\'s name in the note.',
    ],
    faq: [
      ['Can two families book the same time?', 'No. Each slot has one spot, and the sheet refuses a second sign-up.'],
      ['Does it work for office hours, tutoring or photo mini sessions?', 'Yes. Any list of time slots works the same way.'],
    ],
  },
  {
    slug: 'class-party-sign-up-sheet',
    name: 'Class party',
    h1: 'Class party sign-up sheet',
    title: 'Class Party Sign-Up Sheet for Room Parents, Free',
    desc: 'Snacks, drinks, plates, crafts, games and helpers for a classroom party, ready in one line. Parents sign up from the link, no account.',
    example: 'Valentine class party Feb 13',
    intro: [
      'Room parents: type the party and the date and get the usual list: snacks, drinks, plates, craft supplies, a game lead, helpers on the day and clean-up.',
      'Share the link in the class group. Parents pick something and add their name. No logins.',
    ],
    tips: [
      'Check the school\'s food rules first and put them in the description.',
      'Ask for store-bought snacks if the school requires them.',
    ],
    faq: [
      ['Can I use it for field trip chaperones?', 'Yes. Type "field trip chaperones" and you get chaperone and driver slots.'],
    ],
  },
  {
    slug: 'bake-sale-sign-up-sheet',
    name: 'Bake sale',
    h1: 'Bake sale sign-up sheet',
    title: 'Bake Sale Sign-Up Sheet: Bakers and Table Shifts',
    desc: 'One sheet for both jobs at a bake sale: who bakes, and who staffs the table each hour. Free, no ads, no accounts.',
    example: 'Bake sale volunteers Saturday 9am to 1pm, 2 volunteers per shift',
    intro: [
      'A bake sale needs bakers and sellers. This sheet has a bakers slot with room for 10 and hourly table shifts.',
      'Change the numbers to fit your school, club or church.',
    ],
    tips: [
      'Ask bakers to note what they bring and if it contains nuts.',
      'Plan about 2 dozen items per baker.',
    ],
    faq: [
      ['Can I collect money on the sheet?', 'Not yet. The sheet is for who brings and who helps.'],
    ],
  },
  {
    slug: 'carpool-sign-up-sheet',
    name: 'Carpool',
    h1: 'Carpool sign-up sheet',
    title: 'Carpool Sign-Up Sheet: Weekly Driver Rotation, Free',
    desc: 'Set up a weekly driver rotation for practice or school in one line. Parents claim drives from the link. No account, no ads.',
    example: 'Carpool to swim practice every Tuesday both ways',
    intro: [
      'Name the day, and add "both ways" if you need a drive there and back. You get a dated list of drives, one driver each.',
      'Parents claim the drives that suit them. Everyone sees who is driving when.',
    ],
    tips: [
      'Put pick-up time and place in the description.',
      'Write each driver\'s number in their note only if the group agrees. Notes are public on the sheet.',
    ],
    faq: [
      ['Is my phone number shown to everyone?', 'Only if you put it in the note. The separate contact field is only for the organizer.'],
    ],
  },
  {
    slug: 'sign-up-sheet-maker',
    name: 'Any list',
    h1: 'Free online sign-up sheet maker',
    title: 'Free Online Sign-Up Sheet Maker: No Ads, No Login',
    desc: 'Write a list like "need: chips, salsa, cups and ice" and share a sign-up sheet in seconds. No account for you or your group, no ads.',
    example: 'Need: chips, salsa, 2 x ice, cups, napkins and a speaker',
    intro: [
      'Any list works. After a colon, separate items with commas, and put a number in front ("2 x ice") when you need more than one person.',
      'You get a public link for the group and a private edit link for you. Keep the edit link, it is how you change the sheet.',
    ],
    tips: [
      'Bookmark your private edit link. This browser also remembers it under "My sheets".',
      'Close the sheet from your edit page when you have enough people.',
    ],
    faq: [
      ['How is this different from a shared spreadsheet?', 'Nobody can overwrite someone else\'s row, spots fill up and close on their own, and it works well on a phone.'],
      ['Do I need an account?', 'No. Your private edit link is your key.'],
    ],
  },
];

export const templateBySlug = new Map(TEMPLATES.map((t) => [t.slug, t]));
