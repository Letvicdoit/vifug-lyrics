# vifug-lyrics

## Every change also goes to Vifug-app

Anything changed here must also be made in
[Vifug-app](https://github.com/abahvictor360-sketch/Vifug-app), in the same
session, before the work is reported as done. Skip only changes to parts
Vifug-app does not have: `packages/tablet`, `packages/tv`, `receiver/`,
`blog-src/`, `packages/web/src/embedded/`, TV cast and the Receiver beacon.

The repos do not share git history: port by hand, adapting to Vifug-app's code,
following the "Porting a change" steps in Vifug-app's `CLAUDE.md`. If Vifug-app
is not checked out in the session, attach `abahvictor360-sketch/Vifug-app`
first. If the port cannot be done, say so plainly; Vifug-app's daily
"Track vifug-lyrics changes" workflow will list it in its `lyrics-sync` issue.
