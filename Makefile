#
# Copyright Adam Pritchard 2014
# MIT License : https://adampritchard.mit-license.org/
#


DIST_DIR = dist
UTILS_DIR = utils

.PHONY: all clean build release

build: | clean
	cd $(UTILS_DIR); \
	node "build.js";

clean:
	rm -rf $(DIST_DIR)

all: clean build

release:
	python3 $(UTILS_DIR)/build_release.py
