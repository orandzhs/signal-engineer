/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * All Russian game text lives here, separated from the logic in se_game.c.
 */
#ifndef SE_CONTENT_H
#define SE_CONTENT_H

typedef struct SeMissionInfo {
    const char *code;
    const char *title;
    const char *goal;
    const char *desc;
    const char *coach;
    const char *hint;
    const char *role;
    const char *tags;
} SeMissionInfo;

extern const SeMissionInfo SE_MISSIONS[3];

typedef struct SeMastNode {
    const char *name;
    const char *sub;
    int category; /* 1..4: mount / aim / band / link */
    int prerequisite; /* -1 = none */
    const char *why;
} SeMastNode;

extern const SeMastNode SE_M1_NODES[6];

typedef struct SeMastLink {
    const char *name;
    const char *loss;
    const char *why;
} SeMastLink;

extern const SeMastLink SE_M1_LINKS[4];

typedef struct SeKnowledge {
    const char *id;
    const char *title;
    const char *tag;
    const char *text;
    const char *role;
} SeKnowledge;

extern const SeKnowledge SE_KNOWLEDGE[];
extern const int SE_KNOWLEDGE_COUNT;

typedef struct SeLesson {
    const char *title;
    const char *tag;
    const char *body;
    const char *question;
    const char *answers[3];
    int correct;
    const char *explain;
    int practiceMode; /* SeMode to start from "практика" */
} SeLesson;

extern const SeLesson SE_LESSONS[3];

typedef struct SeCareer {
    const char *role;
    const char *base;
    const char *does;
    const char *study;
} SeCareer;

extern const SeCareer SE_CAREERS[4];

typedef struct SeM3Action {
    const char *label;
    int correct;
    const char *answer;
} SeM3Action;

typedef struct SeM3Case {
    const char *code;
    const char *title;
    const char *clue;
    const char *inspectLabel;
    const char *instrument;
    const char *why;
    SeM3Action actions[4];
    int actionCount;
    const char *hint;
} SeM3Case;

extern const SeM3Case SE_M3_CASES[3];

extern const char *const SE_START_TAGLINE;
extern const char *const SE_PROJECT_TEXT;

#endif /* SE_CONTENT_H */
