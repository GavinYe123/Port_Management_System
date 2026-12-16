# backend/Makefile
CC ?= cc
CPPFLAGS += -D_POSIX_C_SOURCE=200809L -Iinclude
CFLAGS += -std=c11 -Wall -Wextra -Wpedantic -O2
LDLIBS += -lm
BUILD ?= build
PROGRAM ?= portrank
MODULES = yearindex seqlist sort search storage strbuf json http_server router cli
OBJECTS = $(addprefix $(BUILD)/,$(addsuffix .o,$(MODULES)))

.PHONY: all test run asan clean
all: $(PROGRAM)

$(PROGRAM): $(OBJECTS) $(BUILD)/main.o
	$(CC) $(LDFLAGS) $^ $(LDLIBS) -o $@

$(BUILD)/%.o: src/%.c
	@mkdir -p $(BUILD)
	$(CC) $(CPPFLAGS) $(CFLAGS) -MMD -MP -c $< -o $@

$(BUILD)/test_core.o: tests/test_core.c
	@mkdir -p $(BUILD)
	$(CC) $(CPPFLAGS) $(CFLAGS) -MMD -MP -c $< -o $@

$(BUILD)/test_core: $(OBJECTS) $(BUILD)/test_core.o
	$(CC) $(LDFLAGS) $^ $(LDLIBS) -o $@

test: $(BUILD)/test_core
	./$(BUILD)/test_core

run: $(PROGRAM)
	./$(PROGRAM)

asan:
	$(MAKE) BUILD=build/asan PROGRAM=build/asan/portrank \
	  CFLAGS='-std=c11 -Wall -Wextra -Wpedantic -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer' \
	  LDFLAGS='-fsanitize=address,undefined' all test

clean:
	$(RM) -r build portrank

-include $(OBJECTS:.o=.d) $(BUILD)/main.d $(BUILD)/test_core.d
