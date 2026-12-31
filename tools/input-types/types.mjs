// What each page under /input-types/ says about its type: what the type is for, where it falls short
// (the reasons people give for not using it), the autocomplete values that go with it, and examples that
// are added to the ones in src/<slug>.html. build.mjs turns this and the fragments into the pages.
//
// To add an example: add a line to `more` for its type and run `node tools/input-types/build.mjs`.
// To add a finding from research: add it to `limits`, with a link when there is a source.

/** One wrapped field. attrs is the input's own attribute string. */
const f = (id, label, attrs, note = '', kind = '') => `<canvas-input${kind ? ` kind="${kind}"` : ''}>
  <label slot="label" for="${id}">${label}</label>
  <input id="${id}" ${attrs}>${note ? `\n  <span slot="note">${note}</span>` : ''}
</canvas-input>`;
const box = (id, label, attrs) => `<canvas-input>
  <input type="checkbox" id="${id}" ${attrs}><label for="${id}">${label}</label>
</canvas-input>`;
const radios = (kind, legend, name, options) => `<canvas-input kind="${kind}">
  <fieldset>
    <legend>${legend}</legend>
    <div class="options">
${options.map(([value, text, on]) => `      <label><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}>${text}</label>`).join('\n')}
    </div>
  </fieldset>
</canvas-input>`;
const pair = (label, attrs, a, b) => `<canvas-input kind="range-pair"${attrs ? ' ' + attrs : ''}>
  <span slot="label">${label}</span>
  <input type="range" ${a}>
  <input type="range" ${b}>
</canvas-input>`;

const checks = (kind, legend, name, options) => `<canvas-input kind="${kind}">
  <fieldset>
    <legend>${legend}</legend>
    <div class="options">
${options.map(([value, text, on]) => `      <label><input type="checkbox" name="${name}" value="${value}"${on ? ' checked' : ''}>${text}</label>`).join('\n')}
    </div>
  </fieldset>
</canvas-input>`;
const seatMap = (id, legend, name, options, cols = 4, aisle = 2) => `<canvas-input kind="seats" data-cols="${cols}" data-aisle="${aisle}">
  <fieldset>
    <legend>${legend}</legend>
    <div class="options">
${options.map(([value, text, on, taken]) => `      <label><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}${taken ? ' disabled' : ''}${value === options[0][0] ? ' required' : ''}>Seat ${text}${taken ? ', taken' : ''}</label>`).join('\n')}
    </div>
  </fieldset>
</canvas-input>`;
const someOf = (legend, name, options, min, max) => `<canvas-input kind="some" data-min="${min}"${max ? ` data-max="${max}"` : ''}>
  <fieldset>
    <legend>${legend}</legend>
    <div class="options">
${options.map(([value, text, on]) => `      <label><input type="checkbox" name="${name}" value="${value}"${on ? ' checked' : ''}>${text}</label>`).join('\n')}
    </div>
  </fieldset>
</canvas-input>`;
const KM = '/lib/canvas-input-kinds-more.js', KR = '/lib/canvas-input-kinds-rules.js';
const KP = '/lib/canvas-input-kinds-pro.js', WH = '/lib/canvas-input-pickers-wheel.js';
const GOVUK_NUMBER = 'https://technology.blog.gov.uk/2020/02/24/why-the-gov-uk-design-system-team-changed-the-input-type-for-numbers/';
const GOVUK_DATES = 'https://design-system.service.gov.uk/patterns/dates/';
const WEBDEV_SIGNIN = 'https://web.dev/articles/sign-in-form-best-practices';
const WEBDEV_PAYMENT = 'https://web.dev/articles/payment-and-address-form-best-practices';
const WEBDEV_OTP = 'https://web.dev/articles/sms-otp-form';
const SPEC_AUTOFILL = 'https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill';

export const GROUPS = [
  ['text-fields', 'Text fields'],
  ['choices', 'Choices'],
  ['ranges', 'Ranges and colour'],
  ['dates', 'Dates and times'],
  ['files', 'Files'],
  ['buttons', 'Buttons, in a whole form'],
];

export const TYPES = [
  {
    slug: 'text', group: 'text-fields', name: 'text', title: 'input type=text, drawn in a canvas',
    intent: `<code>text</code> is the default, and what a browser falls back to for a type it doesn't know. It promises one line of anything. Everything else about what goes in it comes from other attributes: <code>inputmode</code> picks the keyboard, <code>autocomplete</code> says what the value is, <code>pattern</code>, <code>minlength</code> and <code>maxlength</code> check it, <code>autocapitalize</code> and <code>enterkeyhint</code> tune the phone keyboard.`,
    limits: [
      `There's no mask. <code>pattern</code> only says yes or no after the fact, so card numbers, sort codes and references get a JavaScript mask library, and many of those break the caret, paste or autofill.`,
      `<code>maxlength</code> stops typing with no message, and there's no counter. People find out by losing the end of what they pasted.`,
      `It's where numbers that aren't quantities should go. The GOV.UK Design System team <a href="${GOVUK_NUMBER}">moved from <code>type="number"</code> to <code>type="text"</code> with <code>inputmode="numeric"</code></a> for exactly that.`,
      `Tags, chips and tokens have no type at all, so every tag input is a text field with a list built beside it.`,
    ],
    tokens: [['name', 'A whole name in one field'], ['given-name, family-name', 'Only when you have to store them apart'], ['organization', 'Company'], ['address-line1, address-line2', 'Street address, a line per field'], ['address-level2', 'Town or city'], ['postal-code', 'Postcode or ZIP'], ['cc-name, cc-number, cc-exp, cc-csc', 'Card details: all four are text fields, with <code>inputmode="numeric"</code> on the digits'], ['username', 'A sign-in name that is not an email address']],
    pro: [
      ['A social post box: it grows as you type, a ring fills toward the limit, and when you go over it tells you by how much and cuts nothing off.', `<canvas-input kind="compose">
  <label slot="label" for="p-post">Reply to the review</label>
  <textarea id="p-post" name="reply" required data-limit="140" placeholder="Thank them, and answer what they raised">Thank you for staying with us. I'm sorry the lift was out of order on your second night, and it has been repaired since.</textarea>
</canvas-input>`],
    ],
    proCode: [[`${KP}#compose`, 'The ring and the limit.']],
    more: [
      f('x-iban', 'IBAN', 'name="iban" data-mask="AA## #### #### #### #### ##" data-case="upper" autocapitalize="characters" spellcheck="false"', 'Two letters, then twenty digits in fours (the UK length).'),
      f('x-sort', 'Sort code', 'name="sort" inputmode="numeric" data-mask="##-##-##"', 'Digits, but not a quantity: text with a numeric keyboard.'),
      f('x-reg', 'Vehicle registration', 'name="reg" data-mask="AA## AAA" data-case="upper" autocapitalize="characters"'),
      f('x-gift', 'Gift message', 'name="gift" maxlength="80" placeholder="Happy birthday"', 'The bar along the bottom fills as you get near 80 characters.'),
      f('x-post', 'Postcode', 'name="postcode" autocomplete="postal-code" autocapitalize="characters" maxlength="8"'),
    ],
  },
  {
    slug: 'otp', group: 'text-fields', name: 'one-time code', title: 'A one-time code field, drawn in a canvas',
    intent: `There's no type for a code. It's a text input with <code>autocomplete="one-time-code"</code> and <code>inputmode="numeric"</code>, and the browser or the keyboard offers the code from the text message that just arrived.`,
    limits: [
      `The design everyone wants is six boxes, and the usual way to get it is six inputs. That breaks the keyboard's code suggestion, paste and screen readers. <a href="${WEBDEV_OTP}">web.dev's guidance</a> is one input, which is what this draws as six cells.`,
      `<code>type="number"</code> is wrong for a code: it drops a leading zero and has spin buttons.`,
      `The automatic fill depends on the message. The last line has to be <code>@your-domain #123456</code>, and the WebOTP API that reads it is Chromium on Android only.`,
    ],
    tokens: [['one-time-code', 'A code from a text message, an email or an authenticator app'], ['off', 'A PIN or a pairing code that should never be remembered']],
    more: [
      f('x-auth', 'Code from your authenticator app', 'name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}"', '', 'otp'),
      f('x-locker', 'Parcel locker code', 'name="locker" inputmode="numeric" autocomplete="off" maxlength="5" pattern="\\d{5}"', 'Five cells, from <code>maxlength</code>.', 'otp'),
      f('x-backup', 'Backup code', 'name="backup" data-mask="****-****" data-case="upper" autocomplete="off" autocapitalize="characters" spellcheck="false"', 'Letters and digits, so this one is a mask and not cells.'),
    ],
  },
  {
    slug: 'search', group: 'text-fields', name: 'search', title: 'input type=search, drawn in a canvas',
    intent: `<code>search</code> is a text field that tells the phone keyboard to show a search key, and on some platforms adds a clear button. It says "this runs a query" and nothing about results.`,
    limits: [
      `Suggestions aren't part of it. The only native route is <code>&lt;datalist&gt;</code>, which can't be styled, so search boxes become comboboxes from a library.`,
      `The clear button isn't in every browser, and it looks different where it is.`,
      `Recent searches, a keyboard shortcut and a result count are all left to the page.`,
    ],
    tokens: [['off', 'Most site searches: old queries from the browser get in the way of the site\'s own suggestions'], ['on', 'The default: the browser offers what was typed in a field of this name before']],
    pro: [
      ['Editors and design tools have a command palette. This one is a search input and its datalist: type a few letters in order (try "nwb"), use the arrow keys, press Enter.', f('p-cmd', 'Run a command', 'type="search" name="cmd" list="p-cmds" placeholder="Type a command" enterkeyhint="go"', '', 'palette').replace('</canvas-input>', `  <datalist id="p-cmds"><option value="New booking" label="N"></option><option value="New guest" label="G"></option><option value="Check in a guest" label="Ctrl I"></option><option value="Check out a guest" label="Ctrl O"></option><option value="Move a booking" label="M"></option><option value="Print the invoice" label="Ctrl P"></option><option value="Open the housekeeping list"></option><option value="Change the room rate"></option><option value="Block a room for repairs"></option></datalist>\n</canvas-input>`)],
    ],
    proCode: [[`${KP}#palette`, 'The palette: the match, the list and the keys.']],
    more: [
      f('x-order', 'Find an order', 'type="search" name="order" placeholder="Order number or email" enterkeyhint="search" autocomplete="off"'),
      f('x-help', 'Search the help pages', 'type="search" name="q" placeholder="How do I change my booking?" enterkeyhint="search"', 'Press / anywhere on the page to jump here.'),
    ],
  },
  {
    slug: 'email', group: 'text-fields', name: 'email', title: 'input type=email, drawn in a canvas',
    intent: `<code>email</code> gives the keyboard with <kbd>@</kbd> on it and checks the address has the right shape. With <code>multiple</code> it takes a comma-separated list. It's one of the types that nearly everyone keeps.`,
    limits: [
      `The check is for shape only: <code>a@b</code> is valid. A real check is a message sent to the address.`,
      `It doesn't notice <code>gmial.com</code>. Typo suggestions come from a library such as mailcheck.`,
      `<code>multiple</code> shows a plain line of text with commas, so team invites and CC fields are rebuilt as chip inputs.`,
    ],
    tokens: [['email', 'An address to write to: receipts, newsletters, contact forms'], ['username', 'The address someone signs in with. <a href="' + WEBDEV_SIGNIN + '">Password managers look for this one</a>'], ['work email, home email', 'When a form asks for more than one']],
    more: [
      f('x-work', 'Work email', 'type="email" name="work" autocomplete="work email" placeholder="you@company.com"'),
      f('x-invite', 'Invite people to the trip', 'type="email" name="invite" multiple placeholder="one@example.com, two@example.com"', 'Each address becomes a chip after its comma.'),
      f('x-signin', 'Email you signed up with', 'type="email" name="username" autocomplete="username" spellcheck="false"'),
    ],
  },
  {
    slug: 'url', group: 'text-fields', name: 'url', title: 'input type=url, drawn in a canvas',
    intent: `<code>url</code> checks for an absolute URL and gives some phone keyboards a <kbd>/</kbd> and a <kbd>.com</kbd> key.`,
    limits: [
      `It needs the scheme. <code>example.com</code> fails, which is what most people type, so forms swap it for a text field with <code>https://</code> printed in front.`,
      `Any scheme passes, <code>ftp:</code> and <code>javascript:</code> included. Allowing only https takes a <code>pattern</code>.`,
      `It doesn't show what it understood: which part is the host, whether it's secure.`,
    ],
    tokens: [['url', 'A home page or a profile page'], ['photo', 'The address of a picture of the person (rarely used)'], ['impp', 'An instant messaging address, which is a URL']],
    more: [
      f('x-portfolio', 'Portfolio', 'type="url" name="portfolio" autocomplete="url" placeholder="https://"'),
      f('x-repo', 'Git repository (https only)', 'type="url" name="repo" pattern="https://.*" placeholder="https://github.com/you/project"', 'A <code>pattern</code> on top of the type refuses other schemes.'),
    ],
  },
  {
    slug: 'tel', group: 'text-fields', name: 'tel', title: 'input type=tel, drawn in a canvas',
    intent: `<code>tel</code> gives the phone keypad and nothing else. The standard leaves out validation on purpose, because phone numbers differ too much between countries.`,
    limits: [
      `No validation and no formatting, so almost every form adds a library (libphonenumber and a country picker) on top.`,
      `It doesn't know the country. Autofill can hand over <code>+44 7700 900123</code> or <code>07700 900123</code> depending on the token and what was saved, and the field has to cope with both.`,
      `Masks written for typing often break when the whole number arrives at once from autofill or paste.`,
    ],
    tokens: [['tel', 'The whole number with its country code'], ['tel-national', 'The number without the country code'], ['tel-country-code', 'Only the country code, for a separate field'], ['mobile tel, work tel, home tel', 'When a form asks for more than one'], ['tel-extension', 'An extension']],
    pro: [
      ['A phone\'s own dialler: letters under the digits, and holding 0 types a plus.', f('p-dial', 'Number to call', 'type="tel" name="call" autocomplete="tel"', '', 'dialpad')],
    ],
    proCode: [[`${KP}#keypad`, 'The keypad.']],
    more: [
      f('x-worktel', 'Work phone', 'type="tel" name="worktel" autocomplete="work tel"'),
      f('x-national', 'UK mobile, without the +44', 'type="tel" name="national" autocomplete="tel-national"'),
      f('x-intl', 'A number that arrives as +33', 'type="tel" name="intl" value="+33612345678"', 'The country is read from the prefix, as it would be after an autofill.'),
    ],
  },
  {
    slug: 'password', group: 'text-fields', name: 'password', title: 'input type=password, drawn in a canvas',
    intent: `<code>password</code> hides what's typed and tells the browser's password manager that this is a secret to save, fill or generate. Which of those happens depends on <code>autocomplete</code>.`,
    limits: [
      `Chromium has no way to show what you typed (Edge adds a reveal button of its own), so nearly every form adds one.`,
      `It says nothing about strength, and there's no standard way to tell a password manager the site's rules.`,
      `The wrong token costs more than a missing one: <code>current-password</code> on a sign-up form gets an old password filled in, and no token on a new password field loses the offer of a generated one.`,
      `Sites still block paste, which <a href="${WEBDEV_SIGNIN}">works against password managers</a>.`,
    ],
    tokens: [['current-password', 'Sign in, and "confirm it\'s you"'], ['new-password', 'Sign up and change password. The browser offers to generate one'], ['username', 'On the field beside it, so the two are saved together'], ['one-time-code', 'Not a password: a code goes in a text field'], ['off', 'A secret that isn\'t the account\'s password, like an API key']],
    pro: [
      ['Banking apps take a PIN on their own keypad, so the phone keyboard never opens. A hardware keyboard and a password manager still reach the input.', f('p-pin', 'Card PIN', 'type="password" name="pin" maxlength="4" pattern="[0-9]{4}" required autocomplete="off"', '', 'pin')],
      ['Some banks deal the digits in a new order each time, so a watcher can\'t read the PIN from where the fingers went.', f('p-passcode', 'App passcode', 'type="password" name="passcode" maxlength="6" pattern="[0-9]{6}" autocomplete="current-password" data-scramble', '', 'pin')],
    ],
    proCode: [[`${KP}#keypad`, 'The keypad, the dots and the scrambled order.']],
    more: [
      f('x-confirm', 'Confirm it\'s you', 'type="password" name="confirm" autocomplete="current-password" data-rules="off"', 'No strength meter: it\'s an existing password.'),
      f('x-apikey', 'API key', 'type="password" name="apikey" autocomplete="off" data-rules="off" spellcheck="false"', 'Hidden like a password, and not offered to the password manager.'),
    ],
  },
  {
    slug: 'number', group: 'text-fields', name: 'number', title: 'input type=number, drawn in a canvas',
    intent: `<code>number</code> is for a quantity: something you could count up or down by a step. It has spin buttons, <code>min</code>, <code>max</code> and <code>step</code>, and a numeric keypad on a phone.`,
    limits: [
      `It's the type people most often back out of. The GOV.UK Design System team <a href="${GOVUK_NUMBER}">stopped using it</a>: the mouse wheel changed values by accident, letters such as <code>e</code> were let in, and it worked badly with some assistive technology. They use <code>type="text" inputmode="numeric" pattern="[0-9]*"</code>.`,
      `When what was typed isn't a number, <code>value</code> is an empty string, so the page can't show or explain what was wrong.`,
      `Card numbers, phone numbers, postcodes and codes aren't quantities. A leading zero is dropped and the spin buttons make no sense.`,
      `No thousands separators, currency or units in the field, and the spin buttons are too small to tap.`,
    ],
    tokens: [['transaction-amount', 'The amount of a payment'], ['bday-day, bday-month, bday-year', 'A date of birth in three fields. GOV.UK uses text fields with <code>inputmode="numeric"</code> for these'], ['none', 'Most quantities: there\'s nothing for the browser to remember']],
    pro: [
      ['Fitness apps ask for a weight with a tape you drag under a pointer. Flick it and it carries on. The field above it can still be typed in.', f('p-weight', 'Weight', 'type="number" name="weight" min="30" max="200" step="0.1" value="72.5" data-unit=" kg"', '', 'ruler')],
      ['The same tape in whole centimetres.', f('p-height', 'Height', 'type="number" name="height" min="100" max="220" step="1" value="175" data-unit=" cm"', '', 'ruler')],
      ['A timer on iOS is a countdown picker: hours and minutes that aren\'t a time of day. The input holds minutes.', f('p-cook', 'Cooking time', 'type="number" name="cook" min="5" max="480" step="5" value="90"', '', 'duration')],
    ],
    proCode: [[`${KP}#ruler`, 'The tape, its flick and its ticks.'], [`${KM}#duration`, 'The duration: minutes in the input, two wheels under it.']],
    more: [
      f('x-qty', 'Quantity in the basket', 'type="number" name="qty" min="1" max="99" step="1" value="1"'),
      f('x-price', 'Your offer', 'type="number" name="offer" min="0" step="5" value="250" data-format="currency:GBP"'),
      f('x-guests', 'Guests', 'type="number" name="guests" min="1" max="8" step="1" value="2"'),
      f('x-parcel', 'Weight of the parcel', 'type="number" name="weight" min="0.1" max="30" step="0.1" value="1.5" data-format="unit:kilogram"'),
      f('x-account', 'Account number (not a quantity, so not this type)', 'name="account" inputmode="numeric" data-mask="########"', 'A text field with <code>inputmode="numeric"</code>: a leading zero stays.'),
    ],
  },
  {
    slug: 'hidden', group: 'text-fields', name: 'hidden', title: 'input type=hidden and the canvas',
    intent: `<code>hidden</code> carries a value the person never sees: an id, a token, where they came from. It's sent with the form like any other field.`,
    limits: [
      `It has no box, so there's nothing for a canvas to draw. <code>drawElementImage()</code> on one throws.`,
      `It's hidden from the page and not from the person: anyone can change it in developer tools, so the server can't trust it.`,
    ],
    tokens: [],
    more: [],
  },
  {
    slug: 'checkbox', group: 'choices', name: 'checkbox', title: 'input type=checkbox, drawn in a canvas',
    intent: `A checkbox is one yes or no that doesn't depend on the others. It can also look half-ticked (<code>indeterminate</code>), which is how "select all" shows that only some are.`,
    limits: [
      `<code>required</code> means this one box must be ticked. There's no "at least one of these", so that rule is always script. <a href="/input-types/control-some.html">At least, at most</a> puts it on the group as a validity message.`,
      `An unticked box sends nothing at all, and <code>indeterminate</code> can only be set from script and isn't sent.`,
      `For years the box could only be restyled by hiding it and drawing a new one. <code>accent-color</code> changes the colour and nothing else.`,
    ],
    tokens: [],
    pro: [
      ['Payment apps make you slide to pay, so a stray tap can\'t spend money. It\'s a required checkbox: Space checks it from the keyboard.', `<canvas-input kind="slide">
  <label slot="label" for="p-pay">Confirm the payment</label>
  <input type="checkbox" id="p-pay" name="confirm" required data-text="Slide to pay £42.00" data-done="Paid £42.00">
</canvas-input>`],
      ['Material has filter chips. These are checkboxes whose labels wrap.', checks('chips', 'Dietary needs', 'diet', [['veg', 'Vegetarian', true], ['vegan', 'Vegan'], ['gf', 'Gluten free', true], ['nut', 'No nuts'], ['halal', 'Halal'], ['dairy', 'No dairy']])],
      ['Food and fitness apps ask you to pick a few interests before they let you in. HTML has no "at least two of these", so the rule is put on the group as a validity message.', someOf('Pick two or three toppings', 'topping', [['ham', 'Ham'], ['mushroom', 'Mushroom', true], ['olive', 'Olives'], ['pepper', 'Peppers'], ['pineapple', 'Pineapple'], ['chilli', 'Chilli']], 2, 3)],
    ],
    proCode: [[`${KP}#slide`, 'Slide to confirm.'], [`${KP}#chips`, 'The chips.'], [`${KR}#some`, 'At least and at most.']],
    more: [
      `<canvas-input>
  <fieldset class="plainset">
    <legend>Cookies</legend>
    <div class="group-list">
      <div class="row"><input type="checkbox" id="x-c1" name="cookie" value="needed" checked disabled><label for="x-c1">Needed for the site to work</label></div>
      <div class="row"><input type="checkbox" id="x-c2" name="cookie" value="stats"><label for="x-c2">Visitor statistics</label></div>
      <div class="row"><input type="checkbox" id="x-c3" name="cookie" value="ads"><label for="x-c3">Advertising</label></div>
    </div>
  </fieldset>
</canvas-input>`,
      box('x-device', 'Remember this device for 30 days', 'name="remember"'),
      box('x-age', 'I am 18 or over', 'name="adult" required'),
    ],
  },
  {
    slug: 'switch', group: 'choices', name: 'switch', title: 'A switch from a checkbox, drawn in a canvas',
    intent: `A switch is a checkbox that takes effect as soon as it's flipped, with no submit. HTML has no switch type, so it's a checkbox with <code>role="switch"</code> (Safari also has a <code>switch</code> attribute).`,
    limits: [
      `There's no element for it in every browser, so each design system ships its own, often a <code>div</code> with the keyboard and the form value rebuilt by hand.`,
      `It's used where a checkbox was meant. In a form with a submit button, a switch that looks instant and isn't is a lie.`,
    ],
    tokens: [],
    pro: [
      ['A dark theme switch with a sun that becomes a moon. Plenty of sites build this one from divs.', `<canvas-input kind="daynight">
  <input type="checkbox" role="switch" id="p-dark" name="dark"><label for="p-dark">Dark theme</label>
</canvas-input>`],
    ],
    proCode: [[`${KP}#daynight`, 'The sky, the sun and the moon.']],
    more: [
      `<canvas-input>
  <input type="checkbox" role="switch" id="x-s1" name="analytics"><label for="x-s1">Share anonymous usage numbers</label>
</canvas-input>`,
      `<canvas-input>
  <input type="checkbox" role="switch" id="x-s2" name="autoplay" checked><label for="x-s2">Play videos as I scroll</label>
</canvas-input>`,
      `<canvas-input>
  <input type="checkbox" role="switch" id="x-s3" name="roaming" disabled><label for="x-s3">Data roaming (set by your plan)</label>
</canvas-input>`,
    ],
  },
  {
    slug: 'radio', group: 'choices', name: 'radio', title: 'input type=radio, drawn in a canvas',
    intent: `Radio buttons are one choice from a few, all visible at once. The group is every radio with the same <code>name</code>, and the arrow keys move within it.`,
    limits: [
      `Once one is chosen, none can't be chosen again without a reset.`,
      `The designs people want from them (segmented controls, cards with a description, star ratings) aren't something a radio can be styled into easily, so they get rebuilt from <code>div</code>s and lose the arrow keys and the form value.`,
      `The group has no element of its own. The label for the whole set comes from a <code>fieldset</code> and <code>legend</code>, which are awkward to lay out.`,
    ],
    tokens: [],
    pro: [
      ['Feedback screens in apps ask with faces. Five radios, and the canvas bends each mouth.', radios('mood', 'How was your stay?', 'stay', [['1', 'Awful'], ['2', 'Poor'], ['3', 'OK'], ['4', 'Good', true], ['5', 'Great']])],
      ['Airline and cinema apps show a seat map. Each seat is a radio, and a seat that\'s taken is a disabled one.', seatMap('p-seat', 'Choose your seat', 'seat', [['1A', '1A'], ['1B', '1B', false, true], ['1C', '1C'], ['1D', '1D'], ['2A', '2A'], ['2B', '2B'], ['2C', '2C', false, true], ['2D', '2D', false, true], ['3A', '3A'], ['3B', '3B'], ['3C', '3C', true], ['3D', '3D'], ['4A', '4A', false, true], ['4B', '4B'], ['4C', '4C'], ['4D', '4D'], ['5A', '5A'], ['5B', '5B'], ['5C', '5C'], ['5D', '5D']])],
    ],
    proCode: [[`${KP}#mood`, 'The faces.'], [`${KM}#seats`, 'The seat map.']],
    more: [
      radios('cards', 'Delivery', 'speed', [['std', '<b>Standard</b><span>3 to 5 days, free</span>', true], ['next', '<b>Next day</b><span>Order by 8pm, £4.99</span>'], ['slot', '<b>Pick a slot</b><span>A one hour window, £6.99</span>']]),
      radios('segmented', 'Tip', 'tipr', [['0', 'None'], ['10', '10%', true], ['15', '15%'], ['20', '20%']]),
      radios('segmented', 'Billing', 'billing', [['month', 'Monthly', true], ['year', 'Yearly, two months free']]),
      radios('cards', 'Plan', 'plan', [['free', '<b>Free</b><span>One project</span>'], ['pro', '<b>Pro</b><span>Unlimited projects, £8 a month</span>', true], ['team', '<b>Team</b><span>Shared projects, £20 a month</span>']]),
      radios('segmented', 'Units', 'units', [['metric', 'Metric', true], ['imperial', 'Imperial']]),
    ],
  },
  {
    slug: 'range', group: 'ranges', name: 'range', title: 'input type=range, drawn in a canvas',
    intent: `<code>range</code> is for a value where the rough position matters more than the exact number: volume, brightness, how far you'd travel.`,
    limits: [
      `It doesn't show its value. A number beside the slider is always extra markup and script.`,
      `It always has a value (the middle, by default), so it can't be left unanswered and <code>required</code> can never fail.`,
      `Styling the track and thumb needs a different pseudo-element for each engine.`,
      `One thumb only. See <a href="/input-types/price.html">the price range page</a> for two.`,
    ],
    tokens: [],
    pro: [
      ['A thermostat is a knob, on the wall and in every smart home app. Drag anywhere round the arc.', f('p-heat', 'Living room', 'type="range" name="heat" min="10" max="30" step="0.5" value="19.5" data-unit="°" data-scale="heat" data-caption="Heating to"', '', 'dial')],
      ['The same knob for a level, with marks from a datalist.', f('p-gain', 'Headphone volume', 'type="range" name="gain" min="0" max="100" step="1" value="35" data-unit="%" list="p-gain-marks" data-caption="85% is the safe limit"', '', 'dial').replace('</canvas-input>', '  <datalist id="p-gain-marks"><option value="0"></option><option value="25"></option><option value="50"></option><option value="85" label="safe"></option><option value="100"></option></datalist>\n</canvas-input>')],
    ],
    proCode: [[`${KP}#dial`, 'The knob: the value from the angle, and the picture.']],
    more: [
      f('x-bright', 'Screen brightness', 'type="range" name="bright" min="0" max="100" value="70" data-unit="%"'),
      f('x-budget', 'Monthly budget', 'type="range" name="budget" min="200" max="3000" step="50" value="1200" data-format="currency:GBP"'),
      f('x-spice', 'How spicy?', 'type="range" name="spice" min="0" max="4" step="1" value="2" list="x-spice-marks"') .replace('</canvas-input>', '  <datalist id="x-spice-marks"><option value="0" label="None"></option><option value="2" label="Medium"></option><option value="4" label="Hot"></option></datalist>\n</canvas-input>'),
      f('x-zoom', 'Map zoom', 'type="range" name="zoom" min="1" max="20" step="1" value="12"'),
      f('x-walk', 'How far would you walk?', 'type="range" name="walk" min="5" max="60" step="5" value="15" data-unit=" min"'),
    ],
  },
  {
    slug: 'price', group: 'ranges', name: 'price range', title: 'A two-thumb range from two range inputs, drawn in a canvas',
    intent: `HTML has no slider with two thumbs. A price filter, an age band or a time window is two <code>range</code> inputs that have to look like one control.`,
    limits: [
      `Stacking two native sliders is a well-known hack: the top one covers the bottom one unless pointer events are switched off on the inputs and back on for the thumbs.`,
      `Nothing stops the thumbs crossing, so that's script.`,
      `Open UI has written about a range with more than one handle. I haven't checked whether any browser has started on it.`,
    ],
    tokens: [],
    more: [
      pair('Year built', '', 'name="built-min" min="1900" max="2026" value="1960" aria-label="Earliest year"', 'name="built-max" min="1900" max="2026" value="2010" aria-label="Latest year"'),
      pair('Delivery window', 'data-format="time"', 'name="win-from" min="480" max="1200" step="60" value="600" aria-label="Earliest delivery"', 'name="win-to" min="480" max="1200" step="60" value="840" aria-label="Latest delivery"'),
    ],
  },
  {
    slug: 'color', group: 'ranges', name: 'color', title: 'input type=color, drawn in a canvas',
    intent: `<code>color</code> holds one colour as <code>#rrggbb</code> and opens whatever colour dialog the system has.`,
    limits: [
      `The dialog is the problem. It's different on every platform, it can't be styled, and on Android it's a full-screen dialog that's hard to use for something as small as picking a label colour. So this page never opens it. There are seven pickers here, each drawn by the canvas and each writing the input's value: sliders, red green and blue with a hex box, a wheel, a square, a fixed palette, tints of one hue, and a palette that only offers colours you can read. Which one is <code>data-pick</code> on the input.`,
      `One picker can't suit every job. A tag needs six colours, a theme needs a ramp, text needs contrast, and a designer wants the square they know. The system dialog offers the same thing to all of them.`,
      `It can't be empty. The value is <code>#000000</code> until something else is chosen, so "no colour" needs a checkbox beside it.`,
      `No alpha and no palette of your own, short of a <code>&lt;datalist&gt;</code> that only some pickers show.`,
    ],
    tokens: [],
    more: [
      f('x-label', 'Label colour', 'type="color" name="label" value="#be185d" data-swatches="#be185d,#0f766e,#1d4ed8,#b45309,#6d28d9,#475569"'),
      f('x-brand', 'Brand colour, from the style guide', 'type="color" name="brand" value="#7c3aed" data-pick="rgb"', 'Red, green and blue, and a box to paste a hex value into.'),
      f('x-paint', 'Paint for the wall', 'type="color" name="paint" value="#e0a458" data-pick="wheel" data-picker="open"', 'A wheel: the angle is the hue, the distance from the middle is how strong it is.'),
      f('x-photo', 'Tint for the photo', 'type="color" name="tint" value="#3f8fd2" data-pick="square"', 'The square that design tools use: saturation across, brightness down, hue underneath.'),
      f('x-tag', 'Tag colour', 'type="color" name="tag" value="#e25555" data-pick="palette"', 'A fixed palette of 40. Nobody needs sixteen million colours for a tag.'),
      f('x-team', 'Team colour', 'type="color" name="team" value="#1d4ed8" data-pick="palette" data-palette="#1d4ed8,#b91c1c,#15803d,#f59e0b,#111827,#f8fafc"', 'Six colours from <code>data-palette</code>: the only ones the kit comes in.'),
      f('x-theme', 'Theme colour', 'type="color" name="theme" value="#0f766e" data-pick="shades"', 'One hue, nine tints and shades of it, the way a design system names them.'),
      f('x-ink', 'Text colour', 'type="color" name="ink" value="#334155" data-pick="contrast"', 'Colours that would fail 4.5:1 on the background are struck out and can\'t be pressed.'),
      f('x-high', 'Highlighter', 'type="color" name="highlight" value="#fde047" data-swatches="#fde047,#86efac,#93c5fd,#f9a8d4"', 'Pale colours fail the contrast check, which is the point of showing it.'),
    ],
  },
  {
    slug: 'date', group: 'dates', name: 'date', title: 'input type=date, drawn in a canvas',
    intent: `<code>date</code> holds a calendar day as <code>YYYY-MM-DD</code> whatever the person's locale, with <code>min</code>, <code>max</code> and <code>step</code>. That value, and the validation that comes with it, is the part worth keeping.`,
    limits: [
      `The picker is the system's, it can't be styled or given prices, closed days or a range, and on Android it's a dialog that's slow for anything far from today. So nothing on this page opens it. A month of days, a week strip for a date that's soon, and decade-year-month-day for a date of birth are all drawn by the canvas and write the input's value.`,
      `For a date someone knows by heart, such as a date of birth, a calendar is the wrong tool. <a href="${GOVUK_DATES}">GOV.UK asks for day, month and year in three text fields</a>.`,
      `The field shows the date in the browser's locale, not the page's language, and has no placeholder.`,
      `A range is two inputs. That's the subject of <a href="/date-pickers/">the date pickers page</a>.`,
    ],
    tokens: [['bday', 'A date of birth in one field'], ['bday-day, bday-month, bday-year', 'A date of birth in three fields'], ['cc-exp', 'Card expiry. A text field with MM/YY fills more reliably than a date or month input']],
    pro: [
      ['iOS picks a date with three wheels. The day wheel only has the days that month has.', f('p-expiry', 'Passport expiry', 'type="date" name="expiry" value="2031-03-14" min="2026-01-01" max="2037-12-31" data-pick="wheels" data-picker="open" data-quick="off"')],
    ],
    proCode: [[`${WH}#wheels`, 'The wheels for each type.'], [`${WH}#drums`, 'A column that rolls, slows and settles.']],
    more: [
      f('x-passport', 'Passport expires', 'type="date" name="passport" data-quick="off" data-min-today', 'Days before today are struck through and can\'t be pressed.'),
      f('x-return', 'Return by', 'type="date" name="return" data-min-today'),
      f('x-slot', 'Delivery day', 'type="date" name="delivery" data-pick="strip" data-picker="open" data-quick="off" data-min-today', 'A week at a time, for a date that\'s soon.'),
      f('x-born', 'Date of birth', 'type="date" name="bday" autocomplete="bday" data-pick="birth" data-quick="off" data-max-today', 'Decade, year, month, day: four presses and no scrolling back through 480 months.'),
    ],
  },
  {
    slug: 'time', group: 'dates', name: 'time', title: 'input type=time, drawn in a canvas',
    intent: `<code>time</code> holds a time of day as <code>HH:MM</code> in 24-hour form, with <code>step</code> for seconds or for slots.`,
    limits: [
      `Whether the field shows 12 or 24 hours follows the device and ignores the page.`,
      `The system picker is a dial or a pair of wheels and ignores slots: with <code>step="1800"</code> it still offers every minute and fails validation afterwards. The picker drawn here only offers the minutes the step allows, and <code>data-pick="slots"</code> turns it into one button per bookable time.`,
      `It has no time zone and can't hold a duration longer than a day.`,
    ],
    tokens: [],
    pro: [
      ['iOS sets an alarm with wheels. Flick a column and it keeps rolling, then settles on a row.', f('p-alarm', 'Wake me at', 'type="time" name="alarm" value="06:45" step="300" data-pick="wheels" data-picker="open"')],
      ['Android and Material use a clock dial: press the hour, then the minute.', f('p-meet', 'Meeting starts', 'type="time" name="meet" value="14:30" data-pick="clock" data-picker="open"')],
    ],
    proCode: [[`${WH}#drums`, 'A column that rolls, slows and settles.'], [`${WH}#clock`, 'The clock dial.']],
    more: [
      f('x-remind', 'Remind me at', 'type="time" name="remind" step="900" value="08:15"', 'Quarter hours, from <code>step="900"</code>.'),
      f('x-table', 'Table for two', 'type="time" name="table" data-pick="slots" data-picker="open" min="17:30" max="21:30" step="1800" data-taken="19:00,19:30,20:00" required', 'One button per table time. The ones already booked are struck out.'),
      f('x-doctor', 'Appointment', 'type="time" name="appointment" data-pick="slots" min="09:00" max="12:00" step="900" data-taken="09:15,10:00,10:45,11:30"', 'Quarter-hour slots between <code>min</code> and <code>max</code>.'),
      f('x-collect', 'Collect between 10 and 4', 'type="time" name="collect" min="10:00" max="16:00" step="1800" value="11:30"', 'Hours outside <code>min</code> and <code>max</code> can\'t be pressed.'),
    ],
  },
  {
    slug: 'datetime-local', group: 'dates', name: 'datetime-local', title: 'input type=datetime-local, drawn in a canvas',
    intent: `<code>datetime-local</code> is a date and a time with no time zone: "9am on the 3rd, wherever you are". The page has to say whose 9am it means.`,
    limits: [
      `No time zone, which is the first thing a meeting or a flight needs.`,
      `The system picker is the date dialog followed by the time dialog. The one drawn here is a calendar and the hours in one panel.`,
      `The older <code>datetime</code> type, which had a zone, was removed from HTML.`,
    ],
    tokens: [],
    pro: [
      ['iOS reminders: one wheel of days that starts at today, then the hour and the minute.', f('p-remind', 'Remind me', 'type="datetime-local" name="remind" step="300" data-min-today data-pick="wheels" data-picker="open" data-zones="off"')],
    ],
    proCode: [[`${WH}#wheels`, 'The wheels for each type.']],
    more: [
      f('x-flight', 'Flight departs (New York time)', 'type="datetime-local" name="flight" data-zone="America/New_York" data-zones="America/New_York,Europe/London" value="2027-03-14T18:30"'),
      f('x-remind2', 'Remind me', 'type="datetime-local" name="remind" step="900"'),
    ],
  },
  {
    slug: 'month', group: 'dates', name: 'month', title: 'input type=month, drawn in a canvas',
    intent: `<code>month</code> holds a year and a month as <code>YYYY-MM</code>: a statement, a start date on a CV, a card expiry.`,
    limits: [
      `Firefox and Safari on a desktop have no picker for it and show a text field, so most sites use two selects.`,
      `For a card expiry, a text field with <code>autocomplete="cc-exp"</code> is <a href="${WEBDEV_PAYMENT}">what the guidance recommends</a>, and it's what I measured the browser filling.`,
    ],
    tokens: [['cc-exp', 'Card expiry, as one value'], ['cc-exp-month, cc-exp-year', 'Card expiry in two fields']],
    pro: [
      ['iOS has a month and year mode for its wheels, which is what a card expiry or a statement wants.', f('p-statement', 'Statement for', 'type="month" name="statement" value="2026-11" min="2022-01" max="2026-12" data-pick="wheels" data-picker="open"')],
    ],
    proCode: [[`${WH}#wheels`, 'The wheels for each type.']],
    more: [
      f('x-started', 'Started the job in', 'type="month" name="started" value="2021-09"'),
      f('x-budgetm', 'Budget for', 'type="month" name="budgetmonth"'),
    ],
  },
  {
    slug: 'week', group: 'dates', name: 'week', title: 'input type=week, drawn in a canvas',
    intent: `<code>week</code> holds an ISO week as <code>YYYY-Www</code>: a rota, a timesheet, a delivery week.`,
    limits: [
      `Only Chromium has a picker for it. Elsewhere it's a text field that expects <code>2027-W11</code>.`,
      `ISO weeks surprise people: they start on Monday, week 1 is the one with the first Thursday, and some years have 53.`,
      `The field shows a week number, which few people know. The picker here shows the seven dates.`,
    ],
    tokens: [],
    pro: [
      ['No platform has a week wheel that I know of. This one puts the week number and its dates on one row, so nobody has to know what week 3 is.', f('p-delivery', 'Delivery week', 'type="week" name="delivery" value="2027-W03" data-pick="wheels" data-picker="open"')],
    ],
    proCode: [[`${WH}#wheels`, 'The wheels for each type.']],
    more: [
      f('x-deliverw', 'Deliver in the week of', 'type="week" name="deliverweek"'),
      f('x-sprint', 'Sprint starts', 'type="week" name="sprint" value="2027-W02"'),
    ],
  },
  {
    slug: 'file', group: 'files', name: 'file', title: 'input type=file, drawn in a canvas',
    intent: `<code>file</code> opens the system's chooser (or the camera, with <code>capture</code>) and holds what was picked. <code>accept</code> and <code>multiple</code> shape the choice.`,
    limits: [
      `The control is a button and a file name, with no preview, no size, no progress and no way to take one file back out of several. <a href="/input-types/control-files.html">The file list</a> adds that way.`,
      `<code>accept</code> filters the chooser and nothing else. A dropped file of the wrong kind is taken (I measured that in the overview's checks).`,
      `Script can't set the value, only <code>files</code> from a <code>DataTransfer</code>, and picking again replaces the list.`,
    ],
    tokens: [],
    pro: [
      ['Every profile screen frames a photo in a circle. Choose one, drag it, zoom it. The file stays in the file input and the framed square goes in a hidden input beside it.', f('p-avatar', 'Profile photo', 'type="file" name="photo" accept="image/*"', '', 'avatar')],
      ['Couriers and banks have you sign on the glass. The drawing goes in the file input as a PNG, so the form uploads it like any file.', f('p-sign', 'Sign for the parcel', 'type="file" name="signature" accept="image/png" required', '', 'signature')],
      ['Mail and chat apps show each attachment with a cross beside it, and adding another keeps the first. The list is written back to the file input each time.', f('p-attach', 'Attachments', 'type="file" name="attachment" multiple', 'Choose twice and both stay.', 'files')],
    ],
    proCode: [[`${KP}#avatar`, 'Framing the photo.'], [`${KM}#signature`, 'The signature pad.'], [`${KR}#files`, 'The list that files can be taken out of.']],
    more: [
      f('x-receipt', 'Photo of the receipt', 'type="file" name="receipt" accept="image/*" capture="environment"', '<code>capture</code> asks a phone for the camera.'),
      f('x-cv', 'Your CV', 'type="file" name="cv" accept=".pdf,.docx" data-max-size="5"', 'PDF or Word, up to 5 MB.'),
      f('x-damage', 'Photos of the damage', 'type="file" name="damage" accept="image/*" multiple', 'More than one.'),
    ],
  },
  {
    slug: 'buttons', group: 'buttons', name: 'submit, reset, button, image', title: 'Submit, reset, button and image inputs, drawn in a canvas',
    intent: `Four of the 22 types are buttons. <code>submit</code> sends the form after validation, <code>reset</code> puts every field back, <code>button</code> does nothing until script says so, and <code>image</code> is a picture that submits the point that was pressed.`,
    limits: [
      `<code>submit</code> has no "sending" state, so double submits are the page's problem.`,
      `<code>reset</code> clears a whole form with one press and no undo. Most sites remove it.`,
      `<code>image</code> is nearly forgotten, though it's the only control that sends a coordinate with no script.`,
    ],
    tokens: [],
    more: [],
  },
];

export const AUTOFILL = [
  {
    slug: 'autofill-sign-in', name: 'Sign in', title: 'Sign-in forms that a password manager can fill, drawn in a canvas',
    lede: `A sign-in form drawn by a canvas is no use if the password manager can't find it. These three forms keep the inputs in the page's own form with the <code>autocomplete</code> values a browser looks for, and the canvas only draws around them. The table under each form says what your browser did with it.`,
    tokens: [['username', 'The email or name the account is known by, even when the field is <code>type="email"</code>'], ['current-password', 'The password for an account that exists'], ['username webauthn', 'The same field, with passkeys offered in the same list'], ['new-password', 'Only on the new password in a change form']],
    notes: [
      `The inputs are light-DOM children of <code>&lt;canvas-input&gt;</code>, so they're in the page's <code>&lt;form&gt;</code> with stable <code>name</code> and <code>id</code> values and a real submit button. That's <a href="${WEBDEV_SIGNIN}">what a browser needs</a> to offer to save and fill.`,
      `The passkey form only has the markup. Offering a passkey needs a server to make the challenge, which this site doesn't have. The note under the field says whether your browser supports passkeys in the autofill list.`,
      `The change form keeps a read-only <code>username</code> field so the new password is saved against the right account.`,
    ],
  },
  {
    slug: 'autofill-sign-up', name: 'Sign up', title: 'Sign-up forms with the right autocomplete values, drawn in a canvas',
    lede: `Sign-up is where a browser can do the most typing for someone: name, email and phone from what it has saved, and a new password it makes up. Each of those depends on one attribute being right. I've put the values that <a href="${SPEC_AUTOFILL}">the HTML standard defines</a> on a sign-up form and a profile form drawn by a canvas, with a table of what your browser filled.`,
    tokens: [['name', 'The whole name in one field'], ['username', 'The email they\'ll sign in with'], ['new-password', 'A password being chosen. The browser can generate one'], ['tel', 'A phone number with its country code'], ['given-name, family-name, nickname', 'Parts of a name, when they\'re stored apart'], ['organization, organization-title', 'Company and job title'], ['bday', 'Date of birth'], ['url', 'A website']],
    notes: [
      `The password is asked for once. A second "confirm" field makes no sense when the browser typed it.`,
      `A phone number can arrive as <code>+44 7700 900123</code>. The <code>tel</code> kind reads the prefix, sets its country select and shows the national form.`,
      `The date of birth is a <code>date</code> input with the calendar drawn by the canvas. The system's date dialog never opens.`,
    ],
  },
  {
    slug: 'autofill-card', name: 'Card payment', title: 'A payment card drawn in a canvas that the browser can autofill',
    lede: `Card forms are where people most want their own design and where breaking autofill costs the most. So the card here is drawn by a canvas, and the number, name, expiry and security code printed on it are four ordinary inputs with <code>cc-number</code>, <code>cc-name</code>, <code>cc-exp</code> and <code>cc-csc</code>. Focus the security code and the card turns over. If your browser has a card saved, pick it and watch the card fill.`,
    tokens: [['cc-name', 'The name as printed on the card'], ['cc-number', 'The long number. A text field with <code>inputmode="numeric"</code>, never <code>type="number"</code>'], ['cc-exp', 'Expiry as one value. Chromium filled 08/2029 into a field with room for it'], ['cc-exp-month, cc-exp-year', 'Expiry as two fields or selects'], ['cc-csc', 'The security code. A text field, not a password field'], ['cc-type', 'The scheme, when the form asks for it']],
    notes: [
      `<code>&lt;card-face&gt;</code> moves the four inputs into two drawable children of one canvas, the front and the back. They stay inside the page's form.`,
      `The face that's turned away is drawn first, see-through and tiny, so its fields can't be pressed through the face that shows.`,
      `The browser paints a background of its own on a field it filled. A <code>transition</code> of 600,000 seconds on <code>:autofill</code> keeps the field see-through, and the canvas draws a band of light across the card when the count of filled fields goes up.`,
      `The other two forms are the same payment as ordinary fields, and with the expiry as two selects.`,
    ],
  },
  {
    slug: 'autofill-address', name: 'Address', title: 'Address forms with shipping and billing autocomplete, drawn in a canvas',
    lede: `An address is the longest thing people type into a form, and the browser already knows it. The values here are the standard's: <code>address-line1</code>, <code>address-level2</code>, <code>postal-code</code>, <code>country</code>, each with <code>shipping</code> or <code>billing</code> in front so two addresses on one page don't get mixed up. The fields are drawn by a canvas, and the table says what your browser filled.`,
    tokens: [['shipping name', 'Who it\'s going to'], ['shipping address-line1, address-line2', 'The street address, a line per field'], ['shipping address-level2', 'Town or city'], ['shipping address-level1', 'County, state or province'], ['shipping postal-code', 'Postcode or ZIP'], ['shipping country', 'A country code, for a select with codes as its values'], ['billing street-address', 'The whole street part in one textarea'], ['billing country-name', 'A country as text'], ['shipping tel, shipping email', 'Contact details. They need the same <code>shipping</code> word as the rest: a bare <code>email</code> in a shipping form was left empty when I measured it']],
    notes: [
      `The country is a real <code>&lt;select&gt;</code> with ISO codes as its values, which is what <code>country</code> fills. It's drawn in the same box as the text fields.`,
      `<a href="${WEBDEV_PAYMENT}">One box for the street address</a> copes with more of the world's addresses than numbered lines, so the billing form uses a textarea.`,
    ],
  },
  {
    slug: 'autofill-code', name: 'One-time code', title: 'A one-time code field that the phone can fill, drawn in a canvas',
    lede: `A six digit code is the field people most want to draw as six boxes, and six inputs is how that usually breaks. This is one input with <code>autocomplete="one-time-code"</code>, drawn as six cells. On Android the page also asks the WebOTP API for the code from the text message, and puts it in the same input.`,
    tokens: [['one-time-code', 'A code from a text message, an email or an authenticator'], ['username', 'On a read-only field beside it, so a password manager knows which account the code is for']],
    notes: [
      `The WebOTP call is <code>navigator.credentials.get({ otp: { transport: ['sms'] } })</code>. It only answers for a message whose last line names this site, and it's given up when the form is sent.`,
      `Where WebOTP is missing, the keyboard's own suggestion still works because the field is a single input with the right token.`,
    ],
  },
];

// One page per control borrowed from another platform. `take` reuses examples from a type's `pro` list
// ([type slug, index]); `more` adds uses that are only on the control's own page.
const HIG_PICKERS = 'https://developer.apple.com/design/human-interface-guidelines/pickers';
const M3_TIME = 'https://m3.material.io/components/time-pickers/overview';
const M3_CHIPS = 'https://m3.material.io/components/chips/overview';
const APG_SPIN = 'https://www.w3.org/WAI/ARIA/apg/patterns/spinbutton/';
const APG_COMBO = 'https://www.w3.org/WAI/ARIA/apg/patterns/combobox/';
const RA_NUMBER = 'https://react-spectrum.adobe.com/react-aria/NumberField.html';
const MDN_INPUTMODE = 'https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/inputmode';
const MDN_FIELD_SIZING = 'https://developer.mozilla.org/en-US/docs/Web/CSS/field-sizing';
const list = (id, options) => `  <datalist id="${id}">${options.map((o) => (Array.isArray(o) ? `<option value="${o[0]}" label="${o[1]}"></option>` : `<option value="${o}"></option>`)).join('')}</datalist>\n</canvas-input>`;

export const CONTROLS = [
  {
    slug: 'control-wheels', name: 'Wheels', title: 'Rolling wheels for date and time inputs, drawn in a canvas', types: ['time', 'date', 'month', 'week', 'datetime-local'],
    ask: '<code>data-pick="wheels"</code> on the input',
    lede: `iOS picks a time or a date with columns that roll under a finger and settle on a row. I wanted to know if the five date and time inputs could each have that, with the input still holding the value. Flick a column, tap a row, or use the arrow keys on it.`,
    from: `The wheels style of iOS's <code>UIDatePicker</code> (<a href="${HIG_PICKERS}">Apple's guidance on pickers</a>) and Flutter's <code>CupertinoPicker</code>. The week wheel is my own: no platform I looked at has one, and each row says the dates of the week so nobody has to know what week 3 is.`,
    kept: `The value in the input's own format (<code>06:45</code>, <code>2031-03-14</code>, <code>2026-11</code>, <code>2027-W03</code>), <code>min</code>, <code>max</code> and <code>step</code>, <code>required</code>, the form and the label. Rows outside <code>min</code> and <code>max</code> are dimmed and a wheel won't settle on one.`,
    how: [
      `Each column is one focusable element with <code>role="spinbutton"</code>, following <a href="${APG_SPIN}">the spinbutton pattern</a>: Arrow Up and Down move a row, Page Up and Down five, Home and End go to the ends, and <code>aria-valuetext</code> says the row it's on.`,
      `A column has a position and a speed. While a finger is down the position follows it. When it lifts, the speed decays, and under a row and a half a second the column springs to the nearest row that's allowed. The input is written once, when the column settles.`,
      `The rows are text the canvas draws on a cylinder: each row's height is scaled by the cosine of its angle. There are no row elements, so a year wheel of 110 years costs the same as one of 10.`,
      `The day wheel is rebuilt when the month or year settles, so February has 28 or 29 rows.`,
    ],
    take: [['time', 0], ['date', 0], ['month', 0], ['week', 0], ['datetime-local', 0]],
    more: [
      f('c-born', 'Date of birth', 'type="date" name="born" autocomplete="bday" max="2010-12-31" min="1920-01-01" value="1984-07-22" data-pick="wheels" data-quick="off"', 'Closed until you tap the field.'),
      f('c-timer', 'Oven timer ends at', 'type="time" name="timer" value="18:20" step="600" data-pick="wheels"', 'A step of ten minutes gives six rows.'),
    ],
    code: [[`${WH}#drums`, 'A column that rolls, slows and settles.'], [`${WH}#wheels`, 'The columns for each input type.']],
    phone: ['How the wheels feel under a finger: the speed they keep and where they settle', 'That the page doesn\'t scroll while a wheel is dragged', 'A screen reader on the spinbutton columns'],
  },
  {
    slug: 'control-clock', name: 'Clock dial', title: 'A clock dial for input type=time, drawn in a canvas', types: ['time'],
    ask: '<code>data-pick="clock"</code> on the input',
    lede: `Android sets a time on a clock face: press the hour, then the minute. I wanted that on a <code>time</code> input without the system dialog that normally brings it. Press or drag on the dial. Letting go of the hour moves on to the minutes.`,
    from: `The <a href="${M3_TIME}">Material 3 time picker</a>'s dial. Where the visitor's locale counts 24 hours the dial has an inner ring for 13 to 00, as Material's does, and where it counts 12 there are am and pm buttons.`,
    kept: `The value as <code>HH:MM</code>, <code>min</code> and <code>max</code> (a time outside them is pulled back to the nearest end), the form, the label and validation.`,
    how: [
      `The dial is one element with <code>role="spinbutton"</code>. The arrow keys move the hour or the minute by one and Enter moves from hours to minutes.`,
      `The angle of the press from the centre is the value: twelve positions for hours, sixty for minutes. The distance from the centre picks the inner or outer ring.`,
      `The hand is drawn by the canvas and turns the shorter way round to the new value.`,
      `The two large buttons above the dial are real buttons that say which part the dial is setting.`,
    ],
    take: [['time', 1]],
    more: [
      f('c-park', 'Parking until', 'type="time" name="until" value="17:00" min="08:00" max="22:00" data-pick="clock"', 'Between 08:00 and 22:00. Closed until you tap the field.'),
      f('c-call', 'Call me back at', 'type="time" name="callback" required data-pick="clock"', 'Empty and required.'),
    ],
    code: [[`${WH}#clock`, 'The dial: the value from the angle, the keys and the picture.']],
    phone: ['A finger dragged round the dial', 'A screen reader on the dial'],
  },
  {
    slug: 'control-dial', name: 'Dial', title: 'A knob for input type=range, drawn in a canvas', types: ['range'],
    ask: '<code>kind="dial"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `A thermostat is a knob, on the wall and in every smart home app, and a web slider is always a straight line. I wanted to know if a <code>range</code> input could be turned round an arc and still be a range input. Drag anywhere on the arc.`,
    from: `Thermostat and audio apps. Design systems that have one build it without an input: React Aria's <code>ColorWheel</code> is a hue on a circular track with a hidden input for the form.`,
    kept: `The range input keeps the focus, its Arrow, Page, Home and End keys, <code>min</code>, <code>max</code>, <code>step</code>, its <code>datalist</code> (drawn as labelled marks) and its place in the form. Only its pointer handling is switched off, because its own track would read the x position of a press.`,
    how: [
      `The arc runs 270 degrees. A press gives an angle from the centre, the angle gives a fraction of the arc, and the fraction is rounded to the input's <code>step</code>.`,
      `A drag can't jump across the gap at the bottom: a move of more than 60% of the scale in one event is held at the end it came from.`,
      `<code>data-scale="heat"</code> colours the arc from cold to warm in forty short pieces. Blue to orange through the middle of RGB is grey, so it goes through violet and pink.`,
      `The value in the middle is drawn by the canvas with <code>data-unit</code> or <code>data-format</code>, and <code>data-caption</code> is the line under it.`,
    ],
    take: [['range', 0], ['range', 1]],
    more: [
      f('c-oven', 'Oven', 'type="range" name="oven" min="50" max="250" step="10" value="180" data-unit="°C" data-scale="heat" data-caption="Fan"', '', 'dial'),
      f('c-timer', 'Timer', 'type="range" name="minutes" min="0" max="60" step="1" value="12" data-unit=" min" data-caption="Turn to set"', '', 'dial'),
    ],
    code: [[`${KP}#dial`, 'The value from the angle, and the picture.']],
    phone: ['A finger dragged round the arc, and that the page doesn\'t scroll while it is'],
  },
  {
    slug: 'control-ruler', name: 'Ruler', title: 'A ruler tape for input type=number, drawn in a canvas', types: ['number'],
    ask: '<code>kind="ruler"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `Fitness apps ask for a weight or a height with a tape that's dragged under a fixed pointer, because tapping a plus button 40 times is no way to get from 70 to 74. I wanted that under a <code>number</code> input that can still be typed in. Drag the tape or flick it.`,
    from: `The weight and height screens of fitness and health apps. React Aria's <a href="${RA_NUMBER}">NumberField</a> page lists what <code>type="number"</code> gets wrong across browsers, which is why most libraries replace it with a text field.`,
    kept: `The number field itself: you can type in it, its arrow keys step it, and <code>min</code>, <code>max</code>, <code>step</code> and <code>required</code> are checked by the browser. The tape is not in the tab order, because the keyboard already has the field.`,
    how: [
      `One tick is one <code>step</code> and 9 px. A drag moves the value by the ticks that passed under the pointer, and the input gets an <code>input</code> event for each change.`,
      `Let go while moving and the tape keeps its speed, slows, and settles on a tick. A <code>change</code> event fires when it stops.`,
      `Typing in the field moves the tape to match.`,
      `The ticks and numbers are drawn by the canvas for the part of the scale that's in view, so a range of 1,700 steps draws about 45.`,
    ],
    take: [['number', 0], ['number', 1]],
    more: [
      f('c-term', 'Loan term', 'type="number" name="months" min="6" max="84" step="1" value="36" data-unit=" months" data-major="12"', 'A long tick every 12 with <code>data-major</code>.', 'ruler'),
      f('c-shoe', 'UK shoe size', 'type="number" name="shoe" min="3" max="14" step="0.5" value="8.5" data-major="2"', 'Half sizes.', 'ruler'),
    ],
    code: [[`${KP}#ruler`, 'The tape, its flick and its ticks.']],
    phone: ['How the flick feels and where it stops', 'That the page doesn\'t scroll sideways or go back a page while the tape is dragged'],
  },
  {
    slug: 'control-pin', name: 'PIN keypad', title: 'A PIN keypad for input type=password, drawn in a canvas', types: ['password'],
    ask: '<code>kind="pin"</code> on <code>&lt;canvas-input&gt;</code>, with <code>maxlength</code> on the input',
    lede: `Banking apps take a PIN on a keypad of their own, so the phone's keyboard never opens and the digits never show. I wanted that on a real <code>password</code> input, so a hardware keyboard and a password manager still reach it.`,
    from: `Banking and payment apps. Some of them deal the digits in a new order each time so a watcher can't read the PIN from where the fingers went, which is <code>data-scramble</code> here.`,
    kept: `It's a password input with <code>maxlength</code> and <code>pattern</code>, so the value is masked, <code>required</code> and the pattern are checked by the browser, <code>autocomplete</code> works, and it submits under its own name.`,
    how: [
      `<a href="${MDN_INPUTMODE}"><code>inputmode="none"</code></a> is set on the input while it's drawn, which asks the phone not to open its keyboard. A hardware keyboard still types into it.`,
      `Each key is a real button that adds a digit and fires <code>input</code>. The last digit also fires <code>change</code>.`,
      `Anything that isn't a digit is removed on <code>input</code>, so a paste or a filled password can't put letters in.`,
      `The canvas draws a dot for each digit of <code>maxlength</code>, fills them as digits arrive, and runs a wave along them when the last one lands.`,
    ],
    take: [['password', 0], ['password', 1]],
    more: [
      f('c-lock', 'New parental lock', 'type="password" name="lock" maxlength="4" pattern="[0-9]{4}" required autocomplete="new-password"', 'A new PIN, so <code>new-password</code>.', 'pin'),
    ],
    code: [[`${KP}#keypad`, 'The keypad, the dots and the scrambled order.']],
    phone: ['That inputmode="none" keeps the keyboard shut', 'What a password manager offers on the field'],
  },
  {
    slug: 'control-dialpad', name: 'Dialler', title: 'A phone dialler for input type=tel, drawn in a canvas', types: ['tel'],
    ask: '<code>kind="dialpad"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `The phone app's keypad has letters under the digits and a plus on a long press of 0. I wanted to know if a <code>tel</code> input could have that keypad on the page, for a call screen or a kiosk, and stay an ordinary field.`,
    from: `The dialler of every phone. The letters are the standard keypad layout (ABC on 2 to WXYZ on 9).`,
    kept: `The <code>tel</code> input shows the number and can be typed into from a hardware keyboard, <code>autocomplete="tel"</code> can fill it, and <code>maxlength</code> stops the keypad too.`,
    how: [
      `Twelve real buttons. A tap adds the key's character and fires <code>input</code>.`,
      `Holding 0 for 550 ms types a plus, and the click that follows the hold is swallowed so it doesn't also type a 0.`,
      `<code>inputmode="none"</code> keeps the phone keyboard shut while it's drawn.`,
      `The canvas draws the key backgrounds and a ripple from the key that was pressed.`,
    ],
    take: [['tel', 0]],
    more: [
      f('c-ext', 'Extension', 'type="tel" name="ext" maxlength="4" pattern="[0-9]{3,4}"', 'Three or four digits.', 'dialpad'),
    ],
    code: [[`${KP}#keypad`, 'The keypad.']],
    phone: ['The long press on 0 with a finger', 'That the keyboard stays shut'],
  },
  {
    slug: 'control-slide', name: 'Slide to confirm', title: 'Slide to confirm, from a checkbox drawn in a canvas', types: ['checkbox'],
    ask: '<code>kind="slide"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `Payment apps make you slide a handle to pay, so a stray tap can't spend money. Underneath, that's a yes that must be given before the form goes, which is a required checkbox. I wanted to know if a checkbox could be the slide.`,
    from: `"Slide to pay" in payment apps and "slide to power off" on phones.`,
    kept: `A <code>required</code> checkbox: the form won't submit until it's checked, the label names it, and Space checks it from the keyboard. Only the pointer is different: a tap does nothing and a drag to the end checks it.`,
    how: [
      `The checkbox takes no pointer events. The press has to start on the handle, and the handle follows the pointer.`,
      `Let go past 92% of the track and the checkbox is checked and fires <code>input</code> and <code>change</code>. Let go earlier and the handle springs back.`,
      `<code>touch-action: pan-y</code> on the track lets the page scroll up and down from it but keeps a sideways drag.`,
      `Once it's checked an Undo button appears, because there's nothing left to drag.`,
      `<code>data-text</code> and <code>data-done</code> are the words the canvas draws on the track.`,
    ],
    take: [['checkbox', 0]],
    more: [
      `<canvas-input kind="slide" style="--ci-accent:#b42318">
  <label slot="label" for="c-delete">Delete this account</label>
  <input type="checkbox" id="c-delete" name="delete" required data-text="Slide to delete for good" data-done="Deleted">
</canvas-input>`,
      `<canvas-input kind="slide">
  <label slot="label" for="c-arrive">Check in</label>
  <input type="checkbox" id="c-arrive" name="arrived" data-text="Slide when you arrive" data-done="Checked in at reception">
</canvas-input>`,
    ],
    code: [[`${KP}#slide`, 'The drag, the spring back and the picture.']],
    phone: ['The handle against the browser\'s own swipe from the left edge of the screen', 'A screen reader: it should say a required checkbox'],
  },
  {
    slug: 'control-chips', name: 'Filter chips', title: 'Filter chips from checkboxes, drawn in a canvas', types: ['checkbox'],
    ask: '<code>kind="chips"</code> on <code>&lt;canvas-input&gt;</code> around a fieldset',
    lede: `Material has filter chips: a row of pills where any number can be on. That's a group of checkboxes with a different picture, so I wanted to see how little it takes.`,
    from: `<a href="${M3_CHIPS}">Material 3 filter chips</a>. Most web versions are buttons with <code>aria-pressed</code> and a hidden input for the form.`,
    kept: `Each chip is a checkbox in a label inside a fieldset with a legend. They submit as <code>diet=veg&amp;diet=gf</code> with no hidden input, Tab and Space work as for any checkbox, and the legend names the group.`,
    how: [
      `The labels wrap as inline pills. Each checkbox covers its label at opacity 0, so the whole pill is the tap target.`,
      `The canvas draws the pill, its border and a plus whose two bars swing round into a tick as the checkbox is checked.`,
      `There's room for the tick in every chip from the start, so choosing one doesn't move the others.`,
    ],
    take: [['checkbox', 1]],
    more: [
      checks('chips', 'In the room', 'room', [['bath', 'Bath', true], ['balcony', 'Balcony'], ['desk', 'Desk'], ['cot', 'Cot'], ['seaview', 'Sea view', true], ['aircon', 'Air conditioning']]),
      checks('chips', 'Repeat on', 'day', [['mon', 'Mon', true], ['tue', 'Tue'], ['wed', 'Wed', true], ['thu', 'Thu'], ['fri', 'Fri', true], ['sat', 'Sat'], ['sun', 'Sun']]),
    ],
    code: [[`${KP}#chips`, 'The pill and the plus that becomes a tick.']],
    phone: ['Nothing that the test browser didn\'t cover, apart from a screen reader'],
  },
  {
    slug: 'control-mood', name: 'Faces', title: 'A rating of faces from radio inputs, drawn in a canvas', types: ['radio'],
    ask: '<code>kind="mood"</code> on <code>&lt;canvas-input&gt;</code> around a fieldset of radios',
    lede: `Feedback screens in apps ask how it went with a row of faces. It's one answer from a few, so it's a radio group. I wanted the canvas to draw the faces from nothing but the radios, with no images.`,
    from: `Feedback and survey screens, airport "how was security" panels.`,
    kept: `A radio group in a fieldset: one name, one value submitted, arrow keys move between the options, the legend is the question and each face has its word under it as the label.`,
    how: [
      `The mouth of each face is one curve. Its bend goes from a frown at the first option to a smile at the last, so the same code draws three faces or five.`,
      `The chosen face fills with a colour from red to green by its position, grows, and bounces once.`,
      `With a mouse the eyes look toward the pointer. A touch has no hover, so on a phone they look straight ahead.`,
    ],
    take: [['radio', 0]],
    more: [
      radios('mood', 'Did this page help?', 'helped', [['no', 'No'], ['partly', 'Partly'], ['yes', 'Yes']]),
      radios('mood', 'How did the session feel?', 'session', [['1', 'Hard'], ['2', 'Tiring'], ['3', 'Fine', true], ['4', 'Strong'], ['5', 'Easy']]),
    ],
    code: [[`${KP}#mood`, 'The faces.']],
    phone: ['Nothing that the test browser didn\'t cover, apart from a screen reader'],
  },
  {
    slug: 'control-daynight', name: 'Sun and moon switch', title: 'A sun and moon switch from a checkbox, drawn in a canvas', types: ['switch'],
    ask: '<code>kind="daynight"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `Plenty of sites have a dark theme toggle where a sun slides across and becomes a moon, and most build it from divs. I wanted it to be a checkbox with <code>role="switch"</code> and a picture.`,
    from: `Theme toggles on the web and in apps.`,
    kept: `A checkbox with <code>role="switch"</code>: a screen reader says switch, on or off, Space toggles it, a label names it, and it submits like any checkbox.`,
    how: [
      `One spring runs from 0 to 1 when the checkbox changes. Everything in the picture is a function of it: the sky colour, how far the knob is, how visible the stars and clouds are, and the craters on the knob.`,
      `The checkbox is at opacity 0 over the picture and takes the tap itself. Nothing is switched off.`,
      `The page decides what the switch does. This page only shows the control.`,
    ],
    take: [['switch', 0]],
    more: [
      `<canvas-input kind="daynight">
  <input type="checkbox" role="switch" id="c-reader" name="night" checked><label for="c-reader">Night mode in the reader</label>
</canvas-input>`,
    ],
    code: [[`${KP}#daynight`, 'The sky, the sun and the moon.']],
    phone: ['Nothing that the test browser didn\'t cover, apart from a screen reader'],
  },
  {
    slug: 'control-palette', name: 'Command palette', title: 'A command palette from input type=search and a datalist, drawn in a canvas', types: ['search'],
    ask: '<code>kind="palette"</code> on <code>&lt;canvas-input&gt;</code>, with <code>list</code> on the input',
    lede: `Editors and design tools have a command palette: type a few letters, arrow down, Enter. HTML has the parts (a search input and a datalist) but the browser's own popup can't be styled and only matches from the start. I wanted the palette from those same two elements. Try "nwb".`,
    from: `Command palettes in code editors and design tools. The roles and keys follow <a href="${APG_COMBO}">the combobox pattern</a>.`,
    kept: `The search input holds the text and submits it. The choices are the options of its <code>datalist</code>, so the markup is what you'd write with no script, and with no canvas the browser's own popup comes back.`,
    how: [
      `The <code>list</code> attribute is taken off while it's drawn so the browser's popup stays shut. The input gets <code>role="combobox"</code>, <code>aria-expanded</code> and <code>aria-activedescendant</code>.`,
      `A row matches if the letters typed appear in it in order. A match at the start of a word scores more, a gap scores less, and the best five are shown with the matched letters bold.`,
      `Arrow keys move the active row, Enter writes it to the input, Escape closes the list. A press on a row keeps the focus in the input.`,
      `The canvas draws one highlight that slides from row to row. The rows are real buttons with <code>role="option"</code>, and an option's <code>label</code> is drawn at the right as a hint.`,
    ],
    take: [['search', 0]],
    more: [
      f('c-goto', 'Go to a page', 'type="search" name="goto" list="c-pages" placeholder="Page name"', 'No hints, eight rows.', 'palette').replace('<input ', '<input data-rows="8" ').replace('</canvas-input>', list('c-pages', ['Arrivals today', 'Departures today', 'Housekeeping', 'Room plan', 'Rates and offers', 'Guest directory', 'Invoices', 'Reports', 'Staff rota', 'Settings'])),
      f('c-air', 'Flying from', 'type="search" name="from" list="c-airports" placeholder="City or code" required', 'The code is the hint: try "lhr" or "man".', 'palette').replace('</canvas-input>', list('c-airports', [['London Heathrow LHR', 'LHR'], ['London Gatwick LGW', 'LGW'], ['Manchester MAN', 'MAN'], ['Edinburgh EDI', 'EDI'], ['Liverpool LPL', 'LPL'], ['Bristol BRS', 'BRS'], ['Belfast City BHD', 'BHD'], ['Newcastle NCL', 'NCL']])),
    ],
    code: [[`${KP}#palette`, 'The match, the list and the keys.']],
    phone: ['The list with the phone keyboard open over the bottom of the screen', 'A screen reader on the combobox'],
  },
  {
    slug: 'control-compose', name: 'Post box', title: 'A post box with a soft limit from a textarea, drawn in a canvas', types: ['text'],
    ask: '<code>kind="compose"</code> on <code>&lt;canvas-input&gt;</code>, with <code>data-limit</code> on the textarea',
    lede: `<code>maxlength</code> stops typing dead and throws away the end of a paste. Social apps do it better: the box grows, a ring fills as you near the limit, and going over is shown as a number to get back under. I wanted that on a plain textarea.`,
    from: `The post composers of social apps.`,
    kept: `A textarea with its own name, <code>required</code>, the label, and the browser's validation: over the limit it has a custom error, so the form won't submit and the message is on the field.`,
    how: [
      `<a href="${MDN_FIELD_SIZING}"><code>field-sizing: content</code></a> makes the textarea grow with its text. Where a browser doesn't have it, the height is set from <code>scrollHeight</code> on each <code>input</code>.`,
      `There's no <code>maxlength</code>. Past <code>data-limit</code> the field is given a validity message that says how many characters to lose, and nothing typed or pasted is cut.`,
      `The canvas draws a ring in the corner that fills with the count. It turns amber and shows the number for the last twenty, and red with a negative number past the limit.`,
      `A status element off screen says "20 characters left" and "0 characters left" once each for a screen reader.`,
    ],
    take: [['text', 0]],
    more: [
      `<canvas-input kind="compose">
  <label slot="label" for="c-bio">About you</label>
  <textarea id="c-bio" name="bio" data-limit="80" placeholder="One line for your profile"></textarea>
  <span slot="note">Empty, with a limit of 80.</span>
</canvas-input>`,
      `<canvas-input kind="compose">
  <label slot="label" for="c-sms">Text to the guest</label>
  <textarea id="c-sms" name="sms" required data-limit="160">Your room is ready. Reception is open until 11 pm, and the door code is on your booking email.</textarea>
  <span slot="note">160 is one text message.</span>
</canvas-input>`,
    ],
    code: [[`${KP}#compose`, 'The ring and the limit.']],
    phone: ['The box growing with the phone keyboard open'],
  },
  {
    slug: 'control-avatar', name: 'Photo framer', title: 'A profile photo framer on input type=file, drawn in a canvas', types: ['file'],
    ask: '<code>kind="avatar"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `Every profile screen lets you choose a photo, then drag and zoom it inside a circle. On the web that's usually a cropping library and an upload of a new image. I wanted to keep the file in the file input and send the framing beside it.`,
    from: `Profile photo screens in phone apps and social sites.`,
    kept: `The file input holds the file the person chose, untouched, with <code>accept</code>, <code>required</code> and its name. The file chooser is the one system dialog on these pages, because there's nothing a canvas could put in its place.`,
    how: [
      `Until a photo is chosen the file input covers the circle at opacity 0, so a tap opens the chooser and a photo can be dropped on it.`,
      `The photo is decoded with <code>createImageBitmap()</code> and drawn by the canvas inside a circular clip. After that the input takes no pointer, a drag on the circle moves the photo, and a range input zooms it up to three times.`,
      `The square that's framed is written to a hidden input named after the file input with <code>-crop</code> added, as <code>x,y,size</code> in the photo's own pixels. The server cuts the original, so no quality is lost to a canvas export.`,
      `A file that isn't a picture gives the field an error message.`,
    ],
    take: [['file', 0]],
    more: [
      f('c-pet', 'A photo of your dog', 'type="file" name="dog" accept="image/jpeg,image/png,image/webp" required', 'Required. JPEG, PNG or WebP.', 'avatar'),
    ],
    code: [[`${KP}#avatar`, 'Framing the photo.']],
    phone: ['The phone\'s own file chooser and camera', 'Dragging the photo with a finger'],
  },
  {
    slug: 'control-duration', name: 'Duration', title: 'A duration picker on input type=number, drawn in a canvas', types: ['number'],
    ask: '<code>kind="duration"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `A time of day has an input type and a length of time doesn't. "1 h 30 min" ends up as two selects or a text field with a parser. I wanted to know if a <code>number</code> input holding minutes could be the value, with wheels for the hours and minutes on top.`,
    from: `The countdown mode of iOS's <code>UIDatePicker</code>, which is what the Clock app's timer uses. It was on my list of things not built since the first wheels.`,
    kept: `The number input holds minutes. <code>min</code>, <code>max</code> and <code>step</code> mean what they always do, <code>required</code> is checked by the browser, and the server gets one number, not two fields to add up. The field can be typed in, and the wheels roll to match.`,
    how: [
      `The hours wheel runs from 0 to <code>max</code> divided by 60, and the minutes wheel has a row for each <code>step</code>.`,
      `Rows that would take the total under <code>min</code> or over <code>max</code> are dimmed, and the minutes wheel is rebuilt when the hours settle.`,
      `The words beside the label ("1 h 30 min") are the same number read back, so it's clear what 90 means.`,
      `The wheels are the same columns as <a href="/input-types/control-wheels.html">the date and time wheels</a>, three rows tall.`,
    ],
    take: [['number', 2]],
    more: [
      f('c-park', 'Parking', 'type="number" name="parking" min="30" max="240" step="30" value="60"', 'Half hours, from 30 minutes to 4 hours.', 'duration'),
      f('c-meet', 'Meeting length', 'type="number" name="length" min="15" max="180" step="15" value="45" required', 'Quarter hours.', 'duration'),
    ],
    code: [[`${KM}#duration`, 'Minutes in the input, two wheels under it.'], [`${WH}#drums`, 'A column that rolls, slows and settles.']],
    phone: ['How the wheels feel under a finger', 'A screen reader on the two spinbuttons'],
  },
  {
    slug: 'control-signature', name: 'Signature pad', title: 'A signature pad on input type=file, drawn in a canvas', types: ['file'],
    ask: '<code>kind="signature"</code> on <code>&lt;canvas-input&gt;</code>',
    lede: `Couriers, banks and rental desks have you sign on the glass. On the web that's a canvas library and a data URL in a hidden field. I wanted the signature to be a file in a file input, so the form uploads it the way it uploads anything.`,
    from: `Delivery, banking and contract-signing apps.`,
    kept: `A file input with its name, <code>required</code> and <code>accept</code>. After a stroke it holds one file, <code>signature.png</code>, so <code>FormData</code> has it and a required pad is invalid until someone signs. The input takes no pointer, so the file chooser never opens.`,
    how: [
      `Each stroke is a list of points as fractions of the pad's size, so the drawing survives the pad changing width.`,
      `The wrapper's canvas draws the strokes at every paint, with a curve through the midpoints of each pair of points.`,
      `When a stroke ends, the strokes are drawn again on a plain canvas 600 px wide, <code>toBlob()</code> makes a PNG, and a <code>DataTransfer</code> puts it in the input's <code>files</code>. That's one read on a pointer release, from a canvas that isn't the drawable one.`,
      `Under 60 px of line in total the field says the signature is too short. Clear empties the pad and the input.`,
      `There's no keyboard way to draw. A form that needs one should offer a typed name beside the pad, which this page doesn't do.`,
    ],
    take: [['file', 1]],
    more: [
      f('c-initial', 'Initial here', 'type="file" name="initials" accept="image/png"', 'Not required.', 'signature'),
    ],
    code: [[`${KM}#signature`, 'The pad: the strokes and the picture.'], [`${KM}#signature-file`, 'The drawing put in the file input as a PNG.']],
    phone: ['Signing with a finger: the line keeping up, and the page not scrolling', 'A stylus'],
  },
  {
    slug: 'control-seats', name: 'Seat map', title: 'A seat map from radio inputs, drawn in a canvas', types: ['radio'],
    ask: '<code>kind="seats"</code> on <code>&lt;canvas-input&gt;</code>, with <code>data-cols</code> and <code>data-aisle</code>',
    lede: `Airline and cinema apps let you tap a seat on a map. It's one choice from many where some can't be chosen, which is a radio group with some radios disabled. I wanted the canvas to draw the seats from the radios alone.`,
    from: `Seat selection in airline, train and cinema apps.`,
    kept: `A radio group in a fieldset. The value is the seat's name, a taken seat is a <code>disabled</code> radio so the arrow keys skip it, <code>required</code> on the group makes the form wait for a choice, and each radio's label says "Seat 3C" or "Seat 2D, taken" for a screen reader.`,
    how: [
      `The labels are laid out by CSS grid, <code>data-cols</code> across, with a wider gap after the <code>data-aisle</code> column. The label text is there but has no size, and the canvas draws the seat's name.`,
      `Each seat is two rounded rectangles, a back and a cushion. A free seat is an outline, a taken one is grey with a cross, and the chosen one fills with the accent colour and lifts for a moment.`,
      `The key under the map is drawn by the canvas and hidden from a screen reader, which already has the labels.`,
    ],
    take: [['radio', 1]],
    more: [
      seatMap('c-row', 'Screen 2, front rows', 'cinema', [['A1', 'A1'], ['A2', 'A2'], ['A3', 'A3', false, true], ['A4', 'A4', false, true], ['A5', 'A5'], ['A6', 'A6'], ['B1', 'B1'], ['B2', 'B2', false, true], ['B3', 'B3'], ['B4', 'B4'], ['B5', 'B5'], ['B6', 'B6'], ['C1', 'C1'], ['C2', 'C2'], ['C3', 'C3'], ['C4', 'C4'], ['C5', 'C5', false, true], ['C6', 'C6', false, true]], 6, 3),
    ],
    code: [[`${KM}#seats`, 'The seats and the key.']],
    phone: ['Seats this size (42 px) under a thumb', 'A screen reader on the group'],
  },
  {
    slug: 'control-some', name: 'At least, at most', title: 'At least two of a checkbox group, drawn in a canvas', types: ['checkbox'],
    ask: '<code>kind="some"</code> on <code>&lt;canvas-input&gt;</code> around a fieldset, with <code>data-min</code> and <code>data-max</code>',
    lede: `Sign-up screens ask you to pick a few interests, and a pizza order allows three toppings. <code>required</code> on a checkbox means that one box, so "at least two of these" is always script. I wanted the rule to live where the browser's own validation would see it.`,
    from: `Onboarding screens that ask for a few interests, and order forms with a limit on extras.`,
    kept: `A fieldset of checkboxes that submit as <code>topping=olive&amp;topping=chilli</code>. Under the minimum the first checkbox carries a custom validity message, so the form doesn't submit, <code>form.checkValidity()</code> is false and <code>:invalid</code> matches. Nothing is disabled, so every box can still be reached with Tab.`,
    how: [
      `On each <code>change</code> the ticked boxes are counted. Under <code>data-min</code> the message goes on the first checkbox with <code>setCustomValidity()</code>, and it's shown under the group after a submit.`,
      `At <code>data-max</code>, a tick on one more is cancelled in its <code>click</code> event. The browser takes the tick back itself and sends no <code>input</code> or <code>change</code> for it.`,
      `The canvas draws the chips from <code>kind="chips"</code>. When the group is full it draws the ones that are off fainter, and they flash when one is refused.`,
      `The count ("2 of 3") is real text beside the legend.`,
      `A refused tick says nothing to a screen reader. I haven't decided what it should say, so that's a gap.`,
    ],
    take: [['checkbox', 2]],
    more: [
      someOf('How should I reach you?', 'reach', [['email', 'Email'], ['text', 'Text message'], ['phone', 'Phone call'], ['post', 'Post']], 1, 0),
      someOf('Your three favourites', 'genre', [['crime', 'Crime', true], ['scifi', 'Science fiction', true], ['history', 'History', true], ['poetry', 'Poetry'], ['travel', 'Travel'], ['cooking', 'Cooking'], ['nature', 'Nature']], 3, 3),
    ],
    code: [[`${KR}#some`, 'The count, the message and the refused tick.']],
    phone: ['A screen reader on a refused tick'],
  },
  {
    slug: 'control-files', name: 'File list', title: 'A file list you can take a file out of, on input type=file, drawn in a canvas', types: ['file'],
    ask: '<code>kind="files"</code> on <code>&lt;canvas-input&gt;</code>, with <code>data-max-files</code> on the input',
    lede: `Mail and chat apps show each attachment with a way to remove it, and adding another keeps the ones you had. A file input with <code>multiple</code> does neither: choosing again replaces the list, and one file can't be taken out. I wanted both without leaving the file input.`,
    from: `Attachment lists in mail, chat and support forms. On the web it's usually an upload library with its own list and its own request.`,
    kept: `The file input, with its name, <code>accept</code>, <code>required</code> and <code>multiple</code>. Whatever the list shows is what <code>input.files</code> holds, so the form submits those files and a required input is invalid again when the last one is removed. Adding files still opens the system file chooser, because a canvas has nothing to put in its place.`,
    how: [
      `Script can't change <code>files</code> in place, but it can assign the list from a <code>DataTransfer</code>. The kind keeps its own array of <code>File</code> objects and writes it to the input that way.`,
      `When the person chooses or drops files the input holds only the new ones. The kind puts the earlier ones back in front, leaves out a file with the same name, size and date as one already there, and writes the list back.`,
      `Each file has a real Remove button named after it ("Remove map.pdf"). It writes the list back without that file and moves focus to the next button.`,
      `<code>data-max-files</code> on the input leaves out anything past the limit and says so beside the label. That isn't an error, because the input is valid with the files it kept.`,
      `The drop zone and the thumbnails are the plain file kind's, drawn by the canvas.`,
    ],
    take: [['file', 2]],
    more: [
      f('c-photos', 'Photos of the damage', 'type="file" name="photo" accept="image/*" multiple required data-max-files="3"', 'Images only, three at most, at least one.', 'files'),
    ],
    code: [[`${KR}#files`, 'The kept list and the Remove buttons.'], [`${KR}#files-write`, 'The list written back to the input.']],
    phone: ['The Android file chooser adding to the list', 'Remove buttons this size under a thumb'],
  },
];
