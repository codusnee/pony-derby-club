#!/bin/sh
# Mac: 더블클릭하면 서버를 켜고 브라우저를 엽니다
cd "$(dirname "$0")"
(sleep 1.5; open http://localhost:8080) &
node server/server.mjs
