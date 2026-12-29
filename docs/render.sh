#!/bin/sh
# Renders the one-page proposal and the share image with headless Chrome.
cd "$(dirname "$0")" || exit 1
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$C" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf=../public/entscheidungsvorlage.pdf "file://$PWD/entscheidungsvorlage.html" 2>/dev/null
"$C" --headless --disable-gpu --hide-scrollbars --window-size=1200,630 --screenshot=../public/og.png "file://$PWD/og.html" 2>/dev/null
