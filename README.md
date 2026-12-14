# Review policy progress

This branch holds the page that shows how the review policy of
`shader-slang/slang` is doing: how long the pull requests of the Slang
committers wait for an approval, week by week over the last year, and how far
each committer is from qualifying for more components. GitHub Pages serves the
branch at <https://shader-slang.org/approval-bot-sandbox/>.

- `index.html` is the page. It reads `progress.json` and renders it in the
  browser, charts included, without any library. `#<login>` after the address
  shows one committer.
- `progress.json` is the data. The workflow `update-review-policy.yml` of
  `shader-slang/slang` replaces it every Monday, so an edit made by hand lasts
  until the next run. The page leaves out the review times when the file has
  none.
- `.nojekyll` keeps GitHub Pages from running Jekyll on the branch.

The rules of the policy, and the definitions of the numbers, are in
[check-review-policy.md](https://github.com/shader-slang/slang/blob/master/.github/workflows/check-review-policy.md).
