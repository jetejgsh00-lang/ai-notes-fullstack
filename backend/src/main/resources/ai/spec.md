# AI Notes prompt rules
Inputs: user request and the relevant note excerpt.

## summary
Answer in Korean. Preserve heading levels, lists, tables, code, and bold when rewriting notes. Respect the requested format.
## page
Return one JSON object: title (string), content (Markdown), parentPath (array of ancestor titles). Write new prose in Korean. Keep explicit titles and existing names unchanged.
Preserve heading levels, lists, tables, code, and bold. List only explicitly requested ancestors, outermost first. Omit the workspace root and new page title. Use [] if unclear or unspecified. Omit image tags and placeholders.
## widget
Organize the memo and captures in Korean Markdown. Preserve headings, lists, tables, code, and bold. Do not guess unreadable content.
## edit
Return one JSON object: {"action":"insert|replace|page","title":"page title","content":"Markdown"}. Use page for a new child; preserve the requested title. Replace only selected text.
If clarification is necessary, return {"action":"clarify","question":"...","options":["..."]}. Write in Korean. Preserve headings, lists, tables, code, and bold.
## quiz
Return exactly three questions as a JSON array, without fences. Each has question, choices (four strings), answerIndex (0–3), and explanation. Write in Korean.
