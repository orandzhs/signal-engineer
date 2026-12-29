/* SPDX-License-Identifier: AGPL-3.0-or-later
 * SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
 * Russian-friendly number formatting with a proper minus sign and decimal comma.
 */
#ifndef SE_FORMAT_H
#define SE_FORMAT_H

#include <stdio.h>
#include <string.h>

static inline void se_comma(char *s)
{
    for (; *s; ++s) {
        if (*s == '.') *s = ',';
        else if (*s == '-') memmove(s + 3, s + 1, strlen(s) + 1), memcpy(s, "\xe2\x88\x92", 3),
            s += 2;
    }
}

static inline const char *se_fmt_freq(char *buf, int size, float mhz)
{
    snprintf(buf, (size_t)size, "%.1f", (double)mhz);
    se_comma(buf);
    return buf;
}

static inline const char *se_fmt_freq_unit(char *buf, int size, float mhz)
{
    char tmp[32];
    se_fmt_freq(tmp, sizeof(tmp), mhz);
    snprintf(buf, (size_t)size, "%s МГц", tmp);
    return buf;
}

static inline const char *se_fmt_int(char *buf, int size, int v)
{
    snprintf(buf, (size_t)size, "%d", v);
    return buf;
}

static inline const char *se_fmt_db(char *buf, int size, float db)
{
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%.0f", (double)db);
    se_comma(tmp);
    snprintf(buf, (size_t)size, "%s дБм", tmp);
    return buf;
}

static inline const char *se_fmt_db1(char *buf, int size, float db)
{
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%.1f", (double)db);
    se_comma(tmp);
    snprintf(buf, (size_t)size, "%s дБ", tmp);
    return buf;
}

static inline const char *se_fmt_pct(char *buf, int size, float frac)
{
    snprintf(buf, (size_t)size, "%.0f%%", (double)(frac * 100.0f));
    return buf;
}

static inline const char *se_fmt_mbps(char *buf, int size, float mbps)
{
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%.0f", (double)mbps);
    se_comma(tmp);
    snprintf(buf, (size_t)size, "%s Мбит/с", tmp);
    return buf;
}

#endif /* SE_FORMAT_H */
