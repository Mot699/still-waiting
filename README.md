# Still Waiting, for Thunderbird

Shows which of your sent mails nobody answered, and whose mail you forgot to answer. It works on mail you already have. English, German and French.

**Free:** both lists for the last 30 days, the question you asked, reminders one by one, hide for a week or for good.
**Payment is required for:** looking back up to a year, saving reminders for many mails at once, your own reminder text, CSV export. $9 once: https://mot699.github.io/still-waiting/#pro

## How it decides
- Your newest mail in a conversation counts as unanswered when no later mail with the same subject came from that person, or from a colleague at the same company address.
- Out-of-office replies are shown but do not count as an answer.
- If someone answered under a new subject, the mail stays listed with a note that they wrote to you, and about what.
- Automatic addresses and mails to more than 10 people are left out.

## Privacy
No server, no tracking. The add-on makes no network requests of its own. It never sends mail.

## Permissions
`accountsRead` your own addresses and folder types · `messagesRead` headers, and the text of listed mails to find the question · `compose`, `compose.save` reminders and drafts · `storage` your settings

## Develop
No build step and no dependencies. Tests: `node --test test/*.test.mjs`. Package: `zip -r still-waiting.xpi manifest.json LICENSE icons src _locales`
