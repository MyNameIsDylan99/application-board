# Your own job sources

Job search → Search settings → Sources → "Add your own source". Enter a name and an address; the format (RSS/Atom, JSON, web page with job links or schema.org data) is recognised. "Test" shows what was read and which jobs fit your search terms, also before saving.

- Placeholders in the address: `{term}` (one request per search term), `{page}` (page number, up to "Pages per search term"), `{days}` (freshness).
- Choose whether a search term must be in the title, in the title or the text, or not at all.
- Rarely needed: map fields by name or path (`company.name`), give a fixed value (`=Zurich`), build the link (`https://example.com/jobs/{id}`), split the title (`{company}: {title}`), or say what job links of a web page contain (`/jobs/`).
- "Copy as own source" turns a built-in feed into one you can change.
- Addresses with a password or key do not belong here: they would be readable in `search.json`. Please respect the terms of use of the sites you add.
