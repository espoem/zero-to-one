#!/bin/sh
# The build of the shop. Everything that Jenkins does can also be started by hand.
set -eu
case "$1" in
  test)
    mkdir -p reports
    if [ "$(cat price.txt)" -gt 0 ]; then result='<testcase name="price is positive"/>'; else result='<testcase name="price is positive"><failure>price is not positive</failure></testcase>'; fi
    echo "<testsuite name=\"shop\" tests=\"1\">$result</testsuite>" > reports/shop.xml
    ;;
  lint) sh -n build.sh ;;
  package)
    mkdir -p dist
    echo "price=$(cat price.txt)" > dist/shop.txt
    ;;
esac
