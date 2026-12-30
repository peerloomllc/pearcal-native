// Public-holiday date tables, computed fully offline (no API calls). Shared
// between the mobile UI (src/ui) and the desktop UI (src/ui-desktop) so both
// subscribe to the exact same dates. Each get*Holidays(year) returns
// [{ title, date: 'YYYY-MM-DD' }].

function pad (n) { return String(n).padStart(2, '0') }
function ymd (y, m, d) { return `${y}-${pad(m)}-${pad(d)}` }

// Date math that goes through a real Date so month and year boundaries carry.
// Building `ymd(y, m, d - 1)` by hand produced strings like '2022-01-00' when a
// holiday on the 1st shifted backwards.
function shift (y, m, d, delta) {
  const dt = new Date(y, m - 1, d + delta)
  return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}
function parseYmd (s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
function dayOfWeek (s) { return parseYmd(s).getDay() }
function isWeekend (s) { const g = dayOfWeek(s); return g === 0 || g === 6 }
function nextDay (s) {
  const dt = parseYmd(s)
  dt.setDate(dt.getDate() + 1)
  return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}

// UK "substitute day" rule, which Canadian federal practice also follows: a
// holiday landing on a weekend moves FORWARD to the next weekday that no other
// holiday already occupies. Never backwards - that is a US-only convention, and
// applying it here is what put Boxing Day on 25 Dec 2026 (Sat 26 Dec → Fri 25).
// Holidays already on a weekday never move, so they claim their dates first and
// a substitute steps over them (Christmas Sun 25 Dec 2022 → Tue 27, because
// Boxing Day keeps Mon 26).
function applySubstitutes (list) {
  const out = list.map(h => ({ ...h }))
  const taken = new Set(out.filter(h => !isWeekend(h.date)).map(h => h.date))
  const moved = out.filter(h => isWeekend(h.date))
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
  for (const h of moved) {
    let d = h.date
    do { d = nextDay(d) } while (isWeekend(d) || taken.has(d))
    taken.add(d)
    h.date = d
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
}

function nthWeekday (y, m, weekday, n) {
  const first = new Date(y, m - 1, 1).getDay()
  const d = 1 + (weekday - first + 7) % 7 + (n - 1) * 7
  return ymd(y, m, d)
}
function lastWeekday (y, m, weekday) {
  const last = new Date(y, m, 0).getDate()
  const lastDow = new Date(y, m - 1, last).getDay()
  return ymd(y, m, last - ((lastDow - weekday + 7) % 7))
}
function easterOffset (year, days) {
  const { month, day } = computeEaster(year)
  return shift(year, month, day, days)
}
function weekdayOnOrAfter (y, m, d, weekday) {
  const dow = new Date(y, m - 1, d).getDay()
  return shift(y, m, d, (weekday - dow + 7) % 7)
}
function sortByDate (list) {
  return list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
}

// Japan's Sunday-only substitute rule (furikae kyujitsu): a holiday landing on
// Sunday moves forward to the next non-holiday weekday. Saturday holidays stay
// on Saturday.
function applySundaySubstitutes (list) {
  const out = list.map(h => ({ ...h }))
  const taken = new Set(out.filter(h => dayOfWeek(h.date) !== 0).map(h => h.date))
  const moved = sortByDate(out.filter(h => dayOfWeek(h.date) === 0))
  for (const h of moved) {
    let d = h.date
    do { d = nextDay(d) } while (dayOfWeek(d) === 0 || taken.has(d))
    taken.add(d)
    h.date = d
  }
  return sortByDate(out)
}

// Computus (Anonymous Gregorian algorithm) -> { month, day } of Easter Sunday.
export function computeEaster (year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return { month, day }
}

export function getUSFederalHolidays (year) {
  // US federal observed date: Sat→Fri, Sun→Mon. This backwards shift is a US
  // convention only; Canada and the UK move forwards instead.
  function observed (y, m, d) {
    const dow = new Date(y, m - 1, d).getDay()
    if (dow === 6) return shift(y, m, d, -1)
    if (dow === 0) return shift(y, m, d, 1)
    return ymd(y, m, d)
  }
  // Nth weekday of month: e.g. nthWeekday(year,1,1,3) = 3rd Monday of Jan
  function nthWeekday (y, m, weekday, n) {
    let d = 1
    const first = new Date(y, m - 1, 1).getDay()
    d += (weekday - first + 7) % 7
    d += (n - 1) * 7
    return ymd(y, m, d)
  }
  // Last weekday of month
  function lastWeekday (y, m, weekday) {
    const last = new Date(y, m, 0).getDate()
    const lastDow = new Date(y, m - 1, last).getDay()
    const d = last - ((lastDow - weekday + 7) % 7)
    return ymd(y, m, d)
  }
  return [
    { title: "New Year's Day",               date: observed(year, 1,  1)  },
    { title: 'Martin Luther King Jr. Day',   date: nthWeekday(year, 1, 1, 3) },
    { title: "Presidents' Day",              date: nthWeekday(year, 2, 1, 3) },
    { title: 'Memorial Day',                 date: lastWeekday(year, 5, 1)   },
    { title: 'Juneteenth',                   date: observed(year, 6, 19) },
    { title: 'Independence Day',             date: observed(year, 7,  4) },
    { title: 'Labor Day',                    date: nthWeekday(year, 9, 1, 1) },
    { title: 'Columbus Day',                 date: nthWeekday(year, 10, 1, 2)},
    { title: 'Veterans Day',                 date: observed(year, 11, 11) },
    { title: 'Thanksgiving Day',             date: nthWeekday(year, 11, 4, 4)},
    { title: 'Christmas Day',                date: observed(year, 12, 25) },
  ]
}

export function getCanadaHolidays (year) {
  function nthWeekday (y, m, weekday, n) {
    const first = new Date(y, m - 1, 1).getDay()
    let d = 1 + (weekday - first + 7) % 7 + (n - 1) * 7
    return ymd(y, m, d)
  }
  const { month: em, day: ed } = computeEaster(year)
  const easter = new Date(year, em - 1, ed)
  function easterOffset (days) {
    const d = new Date(easter); d.setDate(d.getDate() + days)
    return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate())
  }
  function victoriaDay () {
    const dow = new Date(year, 4, 24).getDay()
    return ymd(year, 5, 24 - ((dow - 1 + 7) % 7))
  }
  return applySubstitutes([
    { title: "New Year's Day",                            date: ymd(year, 1,  1)       },
    { title: 'Good Friday',                               date: easterOffset(-2)       },
    { title: 'Victoria Day',                              date: victoriaDay()          },
    { title: 'Canada Day',                                date: ymd(year, 7,  1)       },
    { title: 'Labour Day',                                date: nthWeekday(year, 9, 1, 1) },
    { title: 'National Day for Truth and Reconciliation', date: ymd(year, 9, 30)       },
    { title: 'Thanksgiving',                              date: nthWeekday(year, 10, 1, 2) },
    { title: 'Remembrance Day',                           date: ymd(year, 11, 11)      },
    { title: 'Christmas Day',                             date: ymd(year, 12, 25)      },
    { title: 'Boxing Day',                                date: ymd(year, 12, 26)      },
  ])
}

export function getBitcoinHolidays (year) {
  return [
    { title: 'Genesis Block Day',      date: ymd(year,  1,  3) },
    { title: 'Hal Finney Day',         date: ymd(year,  1, 12) },
    { title: 'Bitcoin Pizza Day',      date: ymd(year,  5, 22) },
    { title: 'Bitcoin Whitepaper Day', date: ymd(year, 10, 31) },
  ]
}

// Mexico's statutory rest days, from Article 74 of the Ley Federal del Trabajo.
// The 2006 reform pinned three of them to a Monday, so they float rather than
// sitting on the date they commemorate: Constitution Day marks 5 February but is
// taken on the first Monday of the month. Mexico has no substitute-day rule, so
// a holiday landing on a weekend stays there and `applySubstitutes` is
// deliberately not applied here.
export function getMexicoHolidays (year) {
  function nthWeekday (y, m, weekday, n) {
    const first = new Date(y, m - 1, 1).getDay()
    const d = 1 + (weekday - first + 7) % 7 + (n - 1) * 7
    return ymd(y, m, d)
  }
  const list = [
    { title: "New Year's Day",           date: ymd(year, 1, 1)            },
    { title: 'Constitution Day',         date: nthWeekday(year, 2, 1, 1)  },
    { title: "Benito Juárez's Birthday", date: nthWeekday(year, 3, 1, 3)  },
    { title: 'Labour Day',               date: ymd(year, 5, 1)            },
    { title: 'Independence Day',         date: ymd(year, 9, 16)           },
    { title: 'Revolution Day',           date: nthWeekday(year, 11, 1, 3) },
    { title: 'Christmas Day',            date: ymd(year, 12, 25)          },
  ]
  // Federal election day, the first Sunday of June. The 2014 reform put every
  // federal election on that day, three years apart from 2015, with one written
  // in exception: it moved the 2018 election to the first Sunday of July.
  if (year >= 2015 && (year - 2015) % 3 === 0) {
    list.push({ title: 'Election Day', date: nthWeekday(year, year === 2018 ? 7 : 6, 0, 1) })
  }
  // Handover of federal executive power, once every six years. A 2024
  // constitutional change moved it from 1 December to 1 October, taking effect
  // with that year's handover.
  if (year >= 2024 && (year - 2024) % 6 === 0) {
    list.push({ title: 'Inauguration Day', date: ymd(year, 10, 1) })
  } else if (year < 2024 && (year - 2018) % 6 === 0) {
    list.push({ title: 'Inauguration Day', date: ymd(year, 12, 1) })
  }
  return list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
}

export function getUKHolidays (year) {
  return applySubstitutes([
    { title: "New Year's Day",          date: ymd(year, 1, 1)          },
    { title: 'Good Friday',             date: easterOffset(year, -2)   },
    { title: 'Easter Monday',           date: easterOffset(year, 1)    },
    { title: 'Early May Bank Holiday',  date: nthWeekday(year, 5, 1, 1)},
    { title: 'Spring Bank Holiday',     date: lastWeekday(year, 5, 1)  },
    { title: 'Summer Bank Holiday',     date: lastWeekday(year, 8, 1)  },
    { title: 'Christmas Day',           date: ymd(year, 12, 25)        },
    { title: 'Boxing Day',              date: ymd(year, 12, 26)        },
  ])
}

// Australia national public holidays (Fair Work Act 2009). New Year's Day,
// Australia Day, Christmas Day and Boxing Day substitute forward off weekends;
// Anzac Day stays on 25 April nationally.
export function getAustraliaHolidays (year) {
  const subs = applySubstitutes([
    { title: "New Year's Day", date: ymd(year, 1, 1)   },
    { title: 'Australia Day',  date: ymd(year, 1, 26)  },
    { title: 'Christmas Day',  date: ymd(year, 12, 25) },
    { title: 'Boxing Day',     date: ymd(year, 12, 26) },
  ])
  return sortByDate([
    ...subs,
    { title: 'Good Friday',   date: easterOffset(year, -2) },
    { title: 'Easter Monday', date: easterOffset(year, 1)  },
    { title: 'Anzac Day',     date: ymd(year, 4, 25)       },
  ])
}

// New Zealand national public holidays (Holidays Act 2003, Mondayised).
export function getNewZealandHolidays (year) {
  return applySubstitutes([
    { title: "New Year's Day",          date: ymd(year, 1, 1)            },
    { title: "Day after New Year's Day", date: ymd(year, 1, 2)           },
    { title: 'Waitangi Day',            date: ymd(year, 2, 6)            },
    { title: 'Good Friday',             date: easterOffset(year, -2)     },
    { title: 'Easter Monday',           date: easterOffset(year, 1)      },
    { title: 'ANZAC Day',               date: ymd(year, 4, 25)           },
    { title: "King's Birthday",         date: nthWeekday(year, 6, 1, 1)  },
    { title: 'Labour Day',              date: nthWeekday(year, 10, 1, 4) },
    { title: 'Christmas Day',           date: ymd(year, 12, 25)          },
    { title: 'Boxing Day',              date: ymd(year, 12, 26)          },
  ])
}

// Germany nationwide statutory public holidays (all 16 states; no substitute days).
export function getGermanyHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",   date: ymd(year, 1, 1)          },
    { title: 'Good Friday',      date: easterOffset(year, -2)   },
    { title: 'Easter Monday',    date: easterOffset(year, 1)    },
    { title: 'Labour Day',       date: ymd(year, 5, 1)          },
    { title: 'Ascension Day',    date: easterOffset(year, 39)   },
    { title: 'Whit Monday',      date: easterOffset(year, 50)   },
    { title: 'German Unity Day', date: ymd(year, 10, 3)         },
    { title: 'Christmas Day',    date: ymd(year, 12, 25)        },
    { title: 'Boxing Day',       date: ymd(year, 12, 26)        },
  ])
}

// France statutory public holidays (Code du travail Art. L3133-1; no substitute days).
export function getFranceHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",        date: ymd(year, 1, 1)        },
    { title: 'Easter Monday',         date: easterOffset(year, 1)  },
    { title: 'Labour Day',            date: ymd(year, 5, 1)        },
    { title: 'Victory in Europe Day', date: ymd(year, 5, 8)        },
    { title: 'Ascension Day',         date: easterOffset(year, 39) },
    { title: 'Whit Monday',           date: easterOffset(year, 50) },
    { title: 'Bastille Day',          date: ymd(year, 7, 14)       },
    { title: 'Assumption Day',        date: ymd(year, 8, 15)       },
    { title: "All Saints' Day",       date: ymd(year, 11, 1)       },
    { title: 'Armistice Day',         date: ymd(year, 11, 11)      },
    { title: 'Christmas Day',         date: ymd(year, 12, 25)      },
  ])
}

// Spain nationwide public holidays (all autonomous communities; no substitute days).
export function getSpainHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",        date: ymd(year, 1, 1)        },
    { title: 'Epiphany',              date: ymd(year, 1, 6)        },
    { title: 'Good Friday',           date: easterOffset(year, -2) },
    { title: 'Labour Day',            date: ymd(year, 5, 1)        },
    { title: 'Assumption Day',        date: ymd(year, 8, 15)       },
    { title: 'National Day of Spain', date: ymd(year, 10, 12)      },
    { title: "All Saints' Day",       date: ymd(year, 11, 1)       },
    { title: 'Constitution Day',      date: ymd(year, 12, 6)       },
    { title: 'Immaculate Conception', date: ymd(year, 12, 8)       },
    { title: 'Christmas Day',         date: ymd(year, 12, 25)      },
  ])
}

// Italy nationwide statutory public holidays (Law 260/1949; no substitute days).
export function getItalyHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",        date: ymd(year, 1, 1)       },
    { title: 'Epiphany',              date: ymd(year, 1, 6)       },
    { title: 'Easter Sunday',         date: easterOffset(year, 0) },
    { title: 'Easter Monday',         date: easterOffset(year, 1) },
    { title: 'Liberation Day',        date: ymd(year, 4, 25)      },
    { title: 'Labour Day',            date: ymd(year, 5, 1)       },
    { title: 'Republic Day',          date: ymd(year, 6, 2)       },
    { title: 'Assumption Day',        date: ymd(year, 8, 15)      },
    { title: "All Saints' Day",       date: ymd(year, 11, 1)      },
    { title: 'Immaculate Conception', date: ymd(year, 12, 8)      },
    { title: 'Christmas Day',         date: ymd(year, 12, 25)     },
    { title: "St. Stephen's Day",     date: ymd(year, 12, 26)     },
  ])
}

// Netherlands official public holidays. King's Day is 27 April unless that is a
// Sunday, in which case it moves back one day to Saturday 26 April.
export function getNetherlandsHolidays (year) {
  const kingsDate = dayOfWeek(ymd(year, 4, 27)) === 0 ? ymd(year, 4, 26) : ymd(year, 4, 27)
  return sortByDate([
    { title: "New Year's Day", date: ymd(year, 1, 1)        },
    { title: 'Good Friday',    date: easterOffset(year, -2) },
    { title: 'Easter Sunday',  date: easterOffset(year, 0)  },
    { title: 'Easter Monday',  date: easterOffset(year, 1)  },
    { title: "King's Day",     date: kingsDate              },
    { title: 'Liberation Day', date: ymd(year, 5, 5)        },
    { title: 'Ascension Day',  date: easterOffset(year, 39) },
    { title: 'Whit Sunday',    date: easterOffset(year, 49) },
    { title: 'Whit Monday',    date: easterOffset(year, 50) },
    { title: 'Christmas Day',  date: ymd(year, 12, 25)      },
    { title: 'Boxing Day',     date: ymd(year, 12, 26)      },
  ])
}

// Ireland statutory public holidays. Since 2023, St. Brigid's Day is the first
// Monday of February unless 1 February falls on a Friday, in which case it is
// taken on Friday 1 February.
export function getIrelandHolidays (year) {
  const list = [
    { title: "New Year's Day",       date: ymd(year, 1, 1)            },
    { title: "St. Patrick's Day",    date: ymd(year, 3, 17)           },
    { title: 'Easter Monday',        date: easterOffset(year, 1)      },
    { title: 'May Bank Holiday',     date: nthWeekday(year, 5, 1, 1)  },
    { title: 'June Bank Holiday',    date: nthWeekday(year, 6, 1, 1)  },
    { title: 'August Bank Holiday',  date: nthWeekday(year, 8, 1, 1)  },
    { title: 'October Bank Holiday', date: lastWeekday(year, 10, 1)   },
    { title: 'Christmas Day',        date: ymd(year, 12, 25)          },
    { title: "St. Stephen's Day",    date: ymd(year, 12, 26)          },
  ]
  if (year >= 2023) {
    const feb1 = ymd(year, 2, 1)
    const brigid = dayOfWeek(feb1) === 5 ? feb1 : nthWeekday(year, 2, 1, 1)
    list.push({ title: "St. Brigid's Day", date: brigid })
  }
  return sortByDate(list)
}

// Brazil nationwide federal public holidays (no substitute days). Black
// Awareness Day became a national holiday starting in 2024 (Law 14.759/2023).
export function getBrazilHolidays (year) {
  const list = [
    { title: "New Year's Day",            date: ymd(year, 1, 1)        },
    { title: 'Good Friday',               date: easterOffset(year, -2) },
    { title: 'Tiradentes Day',            date: ymd(year, 4, 21)       },
    { title: 'Labour Day',                date: ymd(year, 5, 1)        },
    { title: 'Independence Day',          date: ymd(year, 9, 7)        },
    { title: 'Our Lady of Aparecida',     date: ymd(year, 10, 12)      },
    { title: "All Souls' Day",            date: ymd(year, 11, 2)       },
    { title: 'Republic Proclamation Day', date: ymd(year, 11, 15)      },
    { title: 'Christmas Day',             date: ymd(year, 12, 25)      },
  ]
  if (year >= 2024) {
    list.push({ title: 'Black Awareness Day', date: ymd(year, 11, 20) })
  }
  return sortByDate(list)
}

// Sweden statutory public holidays (Lag om allmanna helgdagar; no substitute days).
export function getSwedenHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",          date: ymd(year, 1, 1)                      },
    { title: 'Epiphany',                date: ymd(year, 1, 6)                      },
    { title: 'Good Friday',             date: easterOffset(year, -2)               },
    { title: 'Easter Sunday',           date: easterOffset(year, 0)                },
    { title: 'Easter Monday',           date: easterOffset(year, 1)                },
    { title: 'May Day',                 date: ymd(year, 5, 1)                      },
    { title: 'Ascension Day',           date: easterOffset(year, 39)               },
    { title: 'National Day of Sweden',  date: ymd(year, 6, 6)                      },
    { title: 'Midsummer Day',           date: weekdayOnOrAfter(year, 6, 20, 6)     },
    { title: "All Saints' Day",         date: weekdayOnOrAfter(year, 10, 31, 6)    },
    { title: 'Christmas Day',           date: ymd(year, 12, 25)                    },
    { title: 'Boxing Day',              date: ymd(year, 12, 26)                    },
  ])
}

// Switzerland federal and widely observed cantonal holidays (no substitute days).
export function getSwitzerlandHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",     date: ymd(year, 1, 1)        },
    { title: 'Good Friday',        date: easterOffset(year, -2) },
    { title: 'Easter Monday',      date: easterOffset(year, 1)  },
    { title: 'Ascension Day',      date: easterOffset(year, 39) },
    { title: 'Whit Monday',        date: easterOffset(year, 50) },
    { title: 'Swiss National Day', date: ymd(year, 8, 1)        },
    { title: 'Christmas Day',      date: ymd(year, 12, 25)      },
    { title: "St. Stephen's Day",  date: ymd(year, 12, 26)      },
  ])
}

// Poland statutory public holidays (no substitute days). Christmas Eve became
// a statutory public holiday starting in 2025.
export function getPolandHolidays (year) {
  const list = [
    { title: "New Year's Day",          date: ymd(year, 1, 1)        },
    { title: 'Epiphany',                date: ymd(year, 1, 6)        },
    { title: 'Easter Sunday',           date: easterOffset(year, 0)  },
    { title: 'Easter Monday',           date: easterOffset(year, 1)  },
    { title: 'Labour Day',              date: ymd(year, 5, 1)        },
    { title: 'Constitution Day',        date: ymd(year, 5, 3)        },
    { title: 'Whit Sunday',             date: easterOffset(year, 49) },
    { title: 'Corpus Christi',          date: easterOffset(year, 60) },
    { title: 'Assumption Day',          date: ymd(year, 8, 15)       },
    { title: "All Saints' Day",         date: ymd(year, 11, 1)       },
    { title: 'Independence Day',        date: ymd(year, 11, 11)      },
    { title: 'Christmas Day',           date: ymd(year, 12, 25)      },
    { title: 'Second Day of Christmas', date: ymd(year, 12, 26)      },
  ]
  if (year >= 2025) {
    list.push({ title: 'Christmas Eve', date: ymd(year, 12, 24) })
  }
  return sortByDate(list)
}

// Austria nationwide statutory public holidays (no substitute days).
export function getAustriaHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",        date: ymd(year, 1, 1)        },
    { title: 'Epiphany',              date: ymd(year, 1, 6)        },
    { title: 'Easter Monday',         date: easterOffset(year, 1)  },
    { title: 'Labour Day',            date: ymd(year, 5, 1)        },
    { title: 'Ascension Day',         date: easterOffset(year, 39) },
    { title: 'Whit Monday',           date: easterOffset(year, 50) },
    { title: 'Corpus Christi',        date: easterOffset(year, 60) },
    { title: 'Assumption Day',        date: ymd(year, 8, 15)       },
    { title: 'National Day',          date: ymd(year, 10, 26)      },
    { title: "All Saints' Day",       date: ymd(year, 11, 1)       },
    { title: 'Immaculate Conception', date: ymd(year, 12, 8)       },
    { title: 'Christmas Day',         date: ymd(year, 12, 25)      },
    { title: "St. Stephen's Day",     date: ymd(year, 12, 26)      },
  ])
}

// Portugal nationwide mandatory public holidays (Codigo do Trabalho Art. 234).
export function getPortugalHolidays (year) {
  return sortByDate([
    { title: "New Year's Day",              date: ymd(year, 1, 1)        },
    { title: 'Good Friday',                 date: easterOffset(year, -2) },
    { title: 'Easter Sunday',               date: easterOffset(year, 0)  },
    { title: 'Freedom Day',                 date: ymd(year, 4, 25)       },
    { title: 'Labour Day',                  date: ymd(year, 5, 1)        },
    { title: 'Corpus Christi',              date: easterOffset(year, 60) },
    { title: 'Portugal Day',                date: ymd(year, 6, 10)       },
    { title: 'Assumption Day',              date: ymd(year, 8, 15)       },
    { title: 'Republic Day',                date: ymd(year, 10, 5)       },
    { title: "All Saints' Day",             date: ymd(year, 11, 1)       },
    { title: 'Restoration of Independence', date: ymd(year, 12, 1)       },
    { title: 'Immaculate Conception',       date: ymd(year, 12, 8)       },
    { title: 'Christmas Day',               date: ymd(year, 12, 25)      },
  ])
}

// Japan national public holidays (Public Holidays Act). Uses the standard
// 1980-2099 astronomical approximations for Vernal and Autumnal Equinox,
// Sunday-only forward substitution and the Citizens' Holiday sandwich rule.
export function getJapanHolidays (year) {
  const vernalDay = Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4))
  const autumnalDay = Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4))
  const base = [
    { title: "New Year's Day",          date: ymd(year, 1, 1)            },
    { title: 'Coming of Age Day',       date: nthWeekday(year, 1, 1, 2)  },
    { title: 'National Foundation Day', date: ymd(year, 2, 11)           },
    ...(year >= 2020 ? [{ title: "Emperor's Birthday", date: ymd(year, 2, 23) }] : []),
    { title: 'Vernal Equinox Day',      date: ymd(year, 3, vernalDay)    },
    { title: 'Shōwa Day',               date: ymd(year, 4, 29)           },
    { title: 'Constitution Memorial Day', date: ymd(year, 5, 3)          },
    { title: 'Greenery Day',            date: ymd(year, 5, 4)            },
    { title: "Children's Day",          date: ymd(year, 5, 5)            },
    { title: 'Marine Day',              date: nthWeekday(year, 7, 1, 3)  },
    { title: 'Mountain Day',            date: ymd(year, 8, 11)           },
    { title: 'Respect for the Aged Day', date: nthWeekday(year, 9, 1, 3) },
    { title: 'Autumnal Equinox Day',    date: ymd(year, 9, autumnalDay)  },
    { title: 'Sports Day',              date: nthWeekday(year, 10, 1, 2) },
    { title: 'Culture Day',             date: ymd(year, 11, 3)           },
    { title: 'Labour Thanksgiving Day', date: ymd(year, 11, 23)          },
  ]
  // Citizens' Holiday (Kokumin no Kyujitsu): a non-Sunday weekday sandwiched
  // directly between two national holidays (for example Silver Week in Sep).
  const baseDates = new Set(base.map(h => h.date))
  const sortedBase = sortByDate([...base])
  const citizens = []
  for (let i = 0; i < sortedBase.length - 1; i++) {
    const mid = nextDay(sortedBase[i].date)
    if (nextDay(mid) === sortedBase[i + 1].date && dayOfWeek(mid) !== 0 && !baseDates.has(mid)) {
      citizens.push({ title: "Citizens' Holiday", date: mid })
    }
  }
  return applySundaySubstitutes([...base, ...citizens])
}

// Islamic (Hijri) date -> 'YYYY-MM-DD', using the arithmetic (tabular) Islamic
// calendar. Pakistan fixes its Islamic holidays by moon sighting, so the real
// date can differ from this by a day. Checked against Pakistan's announced
// dates for 2023-2025: both Eids and Ashura matched, Eid Milad-un-Nabi came out
// one day early.
function hijriToYmd (hy, hm, hd) {
  const jdn = hd + Math.ceil(29.5 * (hm - 1)) + (hy - 1) * 354 + Math.floor((3 + 11 * hy) / 30) + 1948439
  const dt = new Date(Date.UTC(1970, 0, 1) + (jdn - 2440588) * 86400000)
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

// Pakistan federal public holidays. No substitute-day rule. The Islamic
// holidays are approximate (see hijriToYmd) and say so in their titles. A
// Hijri year is about 11 days shorter than a Gregorian one, so the same Islamic
// holiday can fall twice in one Gregorian year; every Hijri year that touches
// `year` is generated and filtered to it.
export function getPakistanHolidays (year) {
  const list = [
    { title: 'Kashmir Solidarity Day', date: ymd(year, 2, 5)   },
    { title: 'Pakistan Day',           date: ymd(year, 3, 23)  },
    { title: 'Labour Day',             date: ymd(year, 5, 1)   },
    { title: 'Independence Day',       date: ymd(year, 8, 14)  },
    { title: 'Quaid-e-Azam Day',       date: ymd(year, 12, 25) },
  ]
  // Youm-e-Takbeer became a public holiday in 2024. Iqbal Day was dropped in
  // 2015 and restored in 2022.
  if (year >= 2024) list.push({ title: 'Youm-e-Takbeer', date: ymd(year, 5, 28) })
  if (year < 2015 || year >= 2022) list.push({ title: 'Iqbal Day', date: ymd(year, 11, 9) })
  const islamic = [
    [1, 9, '9th Muharram'], [1, 10, 'Ashura'],
    [3, 12, 'Eid Milad-un-Nabi'],
    [10, 1, 'Eid ul-Fitr'], [10, 2, 'Eid ul-Fitr Day 2'], [10, 3, 'Eid ul-Fitr Day 3'],
    [12, 10, 'Eid ul-Adha'], [12, 11, 'Eid ul-Adha Day 2'], [12, 12, 'Eid ul-Adha Day 3'],
  ]
  const firstHy = Math.floor((year - 622) * 33 / 32) - 1
  for (let hy = firstHy; hy <= firstHy + 3; hy++) {
    for (const [hm, hd, title] of islamic) {
      const date = hijriToYmd(hy, hm, hd)
      if (date.startsWith(year + '-')) list.push({ title: title + ' (approx.)', date })
    }
  }
  return sortByDate(list)
}

// Subscribable holiday calendars. `color`/`desc` override the per-event
// defaults ('#CF3535' / 'Public Holiday') when present; `colors` (2-3 entries)
// paints a segmented strip instead of a solid color.
export const HOLIDAY_COUNTRIES = [
  { code: 'au',  flag: '🇦🇺', label: 'Australia',      fn: getAustraliaHolidays,   color: '#00008B', colors: ['#00008B', '#FFFFFF', '#FF0000'] },
  { code: 'at',  flag: '🇦🇹', label: 'Austria',        fn: getAustriaHolidays,     color: '#ED2939', colors: ['#ED2939', '#FFFFFF', '#ED2939'] },
  { code: 'br',  flag: '🇧🇷', label: 'Brazil',         fn: getBrazilHolidays,      color: '#009C3B', colors: ['#009C3B', '#FFDF00', '#002776'] },
  { code: 'ca',  flag: '🇨🇦', label: 'Canada',         fn: getCanadaHolidays       },
  { code: 'fr',  flag: '🇫🇷', label: 'France',         fn: getFranceHolidays,      color: '#0055A4', colors: ['#0055A4', '#FFFFFF', '#EF4135'] },
  { code: 'de',  flag: '🇩🇪', label: 'Germany',        fn: getGermanyHolidays,     color: '#DD0000', colors: ['#000000', '#DD0000', '#FFCE00'] },
  { code: 'ie',  flag: '🇮🇪', label: 'Ireland',        fn: getIrelandHolidays,     color: '#169B62', colors: ['#169B62', '#FFFFFF', '#FF883E'] },
  { code: 'it',  flag: '🇮🇹', label: 'Italy',          fn: getItalyHolidays,       color: '#009246', colors: ['#009246', '#FFFFFF', '#CE2B37'] },
  { code: 'jp',  flag: '🇯🇵', label: 'Japan',          fn: getJapanHolidays,       color: '#BC002D', colors: ['#FFFFFF', '#BC002D', '#FFFFFF'] },
  { code: 'mx',  flag: '🇲🇽', label: 'Mexico',         fn: getMexicoHolidays,      color: '#006847', colors: ['#006847', '#FFFFFF', '#CE1126'] },
  { code: 'nl',  flag: '🇳🇱', label: 'Netherlands',    fn: getNetherlandsHolidays, color: '#AE1C28', colors: ['#AE1C28', '#FFFFFF', '#21468B'] },
  { code: 'nz',  flag: '🇳🇿', label: 'New Zealand',    fn: getNewZealandHolidays,  color: '#00247D', colors: ['#00247D', '#FFFFFF', '#CC142B'] },
  { code: 'pk',  flag: '🇵🇰', label: 'Pakistan',       fn: getPakistanHolidays,    color: '#01411C', colors: ['#FFFFFF', '#01411C', '#01411C'] },
  { code: 'pl',  flag: '🇵🇱', label: 'Poland',         fn: getPolandHolidays,      color: '#DC143C', colors: ['#FFFFFF', '#DC143C'] },
  { code: 'pt',  flag: '🇵🇹', label: 'Portugal',       fn: getPortugalHolidays,    color: '#006600', colors: ['#006600', '#FF0000'] },
  { code: 'es',  flag: '🇪🇸', label: 'Spain',          fn: getSpainHolidays,       color: '#AA151B', colors: ['#AA151B', '#F1BF00', '#AA151B'] },
  { code: 'se',  flag: '🇸🇪', label: 'Sweden',         fn: getSwedenHolidays,      color: '#006AA7', colors: ['#006AA7', '#FECC00'] },
  { code: 'ch',  flag: '🇨🇭', label: 'Switzerland',    fn: getSwitzerlandHolidays, color: '#D52B1E', colors: ['#D52B1E', '#FFFFFF'] },
  { code: 'uk',  flag: '🇬🇧', label: 'United Kingdom', fn: getUKHolidays           },
  { code: 'us',  flag: '🇺🇸', label: 'United States',  fn: getUSFederalHolidays,   color: '#B22234', colors: ['#B22234', '#FFFFFF', '#3C3B6E'] },
  { code: 'btc', flag: '₿',  label: 'Bitcoin',        fn: getBitcoinHolidays,     color: '#F7931A', desc: 'Bitcoin Holiday' },
]

export function filterHolidayCountries (query, countries = HOLIDAY_COUNTRIES) {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return countries
  return countries.filter(c =>
    c.label.toLowerCase().includes(q) || c.code.toLowerCase() === q
  )
}

// Stable ID for a holiday calendar event — shared between platforms so the
// same holiday never double-imports across devices.
export function holidayEventId (h) {
  return 'holiday-' + h.date + '-' + holidaySlug(h.title)
}

// The event stored for holiday `h` of a country in HOLIDAY_COUNTRIES.
export function holidayEvent (country, h, updatedAt = Date.now()) {
  return {
    id: holidayEventId(h), title: h.title, date: h.date, allDay: true,
    start: '00:00', end: '00:00', reminder: -1,
    groups: [], invitees: [],
    color: country?.color ?? '#CF3535', colors: country?.colors ?? [],
    desc: country?.desc ?? 'Public Holiday', location: '',
    creatorId: 'system', recurrence: 'none',
    recurrenceId: '', recurrenceEnd: '', recurrenceNth: 0, recurrenceWeekday: 0,
    editPermission: 'everyone', updatedAt,
  }
}

function holidaySlug (title) { return title.replace(/\s+/g, '-').toLowerCase() }

const HOLIDAY_ID_RE = /^holiday-(\d{4})-\d{2}-\d{2}-(.+)$/

// Every event ID `fn`'s calendar produces across `years`.
export function holidayCalendarIds (fn, years) {
  const ids = new Set()
  for (const y of years) for (const h of fn(y)) ids.add(holidayEventId(h))
  return ids
}

// Stored holiday events belonging to `fn`'s calendar over `years` that `keepIds`
// does not claim. Matched on the title slug and year, NOT on the whole ID: the
// ID embeds the observed date, so correcting a date (Boxing Day off 25 Dec)
// orphans the event already on disk and an exact-ID lookup can never find it
// again. `keepIds` carries what other still-active calendars need, so a holiday
// two countries share is never swept out from under the other one.
export function strayHolidayEvents (events, fn, years, keepIds = new Set()) {
  const slugs = new Set()
  for (const y of years) for (const h of fn(y)) slugs.add(holidaySlug(h.title))
  return (events ?? []).filter(e => {
    if (e?.creatorId !== 'system' || keepIds.has(e.id)) return false
    const m = HOLIDAY_ID_RE.exec(e.id ?? '')
    return !!m && years.includes(Number(m[1])) && slugs.has(m[2])
  })
}

// The holidays to add for the `years` a switched-on calendar does not reach yet
// (TODO #278). A year is only added after one that is there: switching a
// calendar off removes its events on every linked device, but the setting stays
// on the device where it was changed. Judged by the holidays no other country
// has, since many share New Year's Day.
export function planNewHolidayYears (events, activeCodes, years, countries = HOLIDAY_COUNTRIES) {
  const ids = new Set((events ?? []).map(e => e.id))
  const keys = new Set((events ?? []).map(e => e.date + '|' + e.title))
  const puts = []
  for (const c of countries) {
    if (!(activeCodes ?? []).includes(c.code)) continue
    const has = y => {
      const others = new Set(countries.filter(o => o !== c).flatMap(o => [...holidayCalendarIds(o.fn, [y])]))
      return [...holidayCalendarIds(c.fn, [y])].some(id => ids.has(id) && !others.has(id))
    }
    for (const y of years) {
      if (!has(y - 1) || has(y)) continue
      for (const h of c.fn(y)) {
        const key = h.date + '|' + h.title
        if (ids.has(holidayEventId(h)) || keys.has(key)) continue
        // An old time, so that any change made by the user counts as newer.
        const ev = holidayEvent(c, h, 1)
        ids.add(ev.id)
        keys.add(key)
        puts.push(ev)
      }
    }
  }
  return puts
}

// Bring already-stored holiday events onto the dates the calendars now compute,
// for the countries in `activeCodes`. Pure: returns { deletes, puts } for the
// caller to apply.
//
// This only ever MOVES an event whose observed date was corrected. It does not
// re-add a holiday that is simply absent, because the user may have deleted that
// one deliberately and a launch-time pass would resurrect it every time. Once
// the dates line up nothing is stray, so the plan comes back empty and repeat
// runs cost nothing - which is what makes it safe on every device and shell.
export function planHolidayRepair (events, activeCodes, years, now = 0, countries = HOLIDAY_COUNTRIES) {
  const active = countries.filter(c => (activeCodes ?? []).includes(c.code))
  if (!active.length) return { deletes: [], puts: [] }
  const keepIds = new Set()
  for (const c of active) for (const id of holidayCalendarIds(c.fn, years)) keepIds.add(id)
  const existing = new Set((events ?? []).map(e => e.id))
  const deletes = []
  const puts = []
  const handled = new Set()
  for (const c of active) {
    // Keyed on the year the calendar was generated FOR, which is not always the
    // year in the resulting date: US New Year's Day 2022 is observed 31 Dec 2021.
    const target = new Map()
    for (const y of years) for (const h of c.fn(y)) target.set(y + '|' + holidaySlug(h.title), h)
    for (const ev of strayHolidayEvents(events, c.fn, years, keepIds)) {
      if (handled.has(ev.id)) continue
      const m = HOLIDAY_ID_RE.exec(ev.id)
      const h = target.get(m[1] + '|' + m[2])
      if (!h) continue  // no date to move it to; leave it alone rather than guess
      handled.add(ev.id)
      deletes.push(ev)
      const id = holidayEventId(h)
      if (existing.has(id)) continue  // corrected date already present; just drop the stray
      existing.add(id)
      // Carry the stored event's own fields over, so a reminder or colour the
      // user set on the holiday survives the move.
      puts.push({ ...ev, id, date: h.date, title: h.title, updatedAt: now })
    }
  }
  return { deletes, puts }
}
