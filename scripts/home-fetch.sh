#!/bin/sh
# Fetch the madrasah totals from the Ministry of Religious Affairs, which does not answer GitHub's runners, with the
# small Rust binary and push the data. Cloudflare builds the site after the push.
set -u

cd "$(dirname "$0")/.." || exit 1
PATH="$PATH:/usr/local/bin"

exec 9> .git/home-fetch.lock

if ! flock -n 9; then
  echo "home-fetch: another run is still busy" >&2
  exit 1
fi

save() {
  git add data/madrasah.csv || return 1
  git diff --cached --quiet || git commit --quiet -m "Update madrasah $(date -u +%F) from home"
}

# In a rebase, "theirs" are the commits of this box, so its newer data wins.
pull() {
  git pull --rebase --quiet -X theirs && return 0
  git rebase --abort 2> /dev/null
  return 1
}

# Files and commits that an interrupted run left behind would stop the pull. They are good data, so they go along.
if ! save || ! pull; then
  echo "home-fetch: git could not get the newest data" >&2
  exit 1
fi

status=0
sekolah-fetch madrasah || status=1

if ! save; then
  echo "home-fetch: git commit failed" >&2
  exit 1
fi

if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
  exit "$status"
fi

for attempt in 1 2 3; do
  if git push --quiet; then
    echo "home-fetch: pushed"
    exit "$status"
  fi

  sleep $((attempt * 5))
  pull
done

echo "home-fetch: git push failed; the next run tries again" >&2
exit 1
