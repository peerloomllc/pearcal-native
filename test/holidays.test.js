// Canada / UK Boxing Day was landing on 25 Dec 2026, on top of Christmas Day.
// Cause: the shared `observed()` applied the US Sat->Fri rule, so Sat 26 Dec
// moved BACKWARDS onto the 25th. Canada and the UK substitute forwards instead.
// Two neighbours came out of the same code: hand-built date strings underflowed
// to '2022-01-00' when a holiday on the 1st shifted back, and nothing stopped
// two holidays claiming one date.
// (bugfix/holiday-observed-dates)
const test = require('node:test')
const assert = require('node:assert/strict')

const load = import('../src/ui-shared/lib/holidays.js')

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032]
const dateOf = (list, title) => list.find(h => h.title === title)?.date
// 'YYYY-MM-DD' -> local Date, without the UTC shift `new Date(str)` applies.
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const isWeekend = s => [0, 6].includes(parse(s).getDay())

// ── the reported bug ──────────────────────────────────────────────────────
test('Boxing Day 2026 substitutes forward to Mon 28 Dec, not back onto Christmas', async () => {
  const { getCanadaHolidays, getUKHolidays } = await load
  for (const fn of [getCanadaHolidays, getUKHolidays]) {
    const hs = fn(2026)
    assert.equal(dateOf(hs, 'Christmas Day'), '2026-12-25')  // Fri, stays put
    assert.equal(dateOf(hs, 'Boxing Day'), '2026-12-28')     // Sat 26 -> Mon 28
  }
})

// ── the substitute rule in general ────────────────────────────────────────
test('Canada and UK holidays never land on a weekend', async () => {
  const { getCanadaHolidays, getUKHolidays } = await load
  for (const year of YEARS) {
    for (const fn of [getCanadaHolidays, getUKHolidays]) {
      for (const h of fn(year)) {
        assert.ok(!isWeekend(h.date), `${h.title} ${year} fell on a weekend: ${h.date}`)
      }
    }
  }
})

test('no two holidays in one calendar share a date', async () => {
  const { getCanadaHolidays, getUKHolidays, getUSFederalHolidays, getMexicoHolidays } = await load
  for (const year of YEARS) {
    for (const fn of [getCanadaHolidays, getUKHolidays, getUSFederalHolidays, getMexicoHolidays]) {
      const dates = fn(year).map(h => h.date)
      assert.equal(new Set(dates).size, dates.length, `duplicate date in ${year}: ${dates}`)
    }
  }
})

test('a weekday holiday keeps its date and the weekend one steps over it', async () => {
  const { getUKHolidays } = await load
  // gov.uk 2022: Boxing Day Mon 26 Dec, Christmas Day substitute Tue 27 Dec.
  // Christmas is listed first, so this only holds if weekday dates are reserved
  // before any substitute is placed.
  const hs = getUKHolidays(2022)
  assert.equal(dateOf(hs, 'Boxing Day'), '2022-12-26')
  assert.equal(dateOf(hs, 'Christmas Day'), '2022-12-27')
})

test('substitutes match the published Canadian federal dates', async () => {
  const { getCanadaHolidays } = await load
  const y2023 = getCanadaHolidays(2023)
  assert.equal(dateOf(y2023, 'Canada Day'), '2023-07-03')          // Sat 1 -> Mon 3
  assert.equal(dateOf(y2023, 'Remembrance Day'), '2023-11-13')     // Sat 11 -> Mon 13
  const y2027 = getCanadaHolidays(2027)
  assert.equal(dateOf(y2027, 'Christmas Day'), '2027-12-27')       // Sat 25 -> Mon 27
  assert.equal(dateOf(y2027, 'Boxing Day'), '2027-12-28')          // Sun 26 -> Tue 28
})

// ── date arithmetic ───────────────────────────────────────────────────────
test('every holiday date is a real calendar date', async () => {
  const { getCanadaHolidays, getUKHolidays, getUSFederalHolidays, getBitcoinHolidays, getMexicoHolidays } = await load
  for (const year of YEARS) {
    for (const fn of [getCanadaHolidays, getUKHolidays, getUSFederalHolidays, getBitcoinHolidays, getMexicoHolidays]) {
      for (const h of fn(year)) {
        assert.match(h.date, /^\d{4}-\d{2}-\d{2}$/, `${h.title} ${year}: ${h.date}`)
        // Round-tripping catches '2022-01-00', which matches the shape above.
        const d = parse(h.date)
        const back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        assert.equal(back, h.date, `${h.title} ${year} is not a real date`)
      }
    }
  }
})

test('US federal keeps its own backwards Sat->Fri rule, across the year boundary', async () => {
  const { getUSFederalHolidays } = await load
  // Sat 1 Jan 2022 was observed Fri 31 Dec 2021, per OPM.
  assert.equal(dateOf(getUSFederalHolidays(2022), "New Year's Day"), '2021-12-31')
  assert.equal(dateOf(getUSFederalHolidays(2028), "New Year's Day"), '2027-12-31')
  // Sun 25 Dec 2022 -> Mon 26 Dec.
  assert.equal(dateOf(getUSFederalHolidays(2022), 'Christmas Day'), '2022-12-26')
})

// ── Mexico (Art. 74 LFT) ───────────────────────────────────────
test('the three floating Mexican holidays match the published dates', async () => {
  const { getMexicoHolidays } = await load
  const y2025 = getMexicoHolidays(2025)
  assert.equal(dateOf(y2025, 'Constitution Day'), '2025-02-03')          // 1st Mon Feb
  assert.equal(dateOf(y2025, "Benito Juárez's Birthday"), '2025-03-17')  // 3rd Mon Mar
  assert.equal(dateOf(y2025, 'Revolution Day'), '2025-11-17')           // 3rd Mon Nov
  const y2026 = getMexicoHolidays(2026)
  assert.equal(dateOf(y2026, 'Constitution Day'), '2026-02-02')
  assert.equal(dateOf(y2026, "Benito Juárez's Birthday"), '2026-03-16')
  assert.equal(dateOf(y2026, 'Revolution Day'), '2026-11-16')
})

test('Mexican fixed-date holidays never move, weekend or not', async () => {
  const { getMexicoHolidays } = await load
  // 16 Sep 2029 is a Sunday and 1 May 2027 a Saturday. Mexico has no substitute
  // day, so both stay where they fall.
  assert.equal(dateOf(getMexicoHolidays(2029), 'Independence Day'), '2029-09-16')
  assert.equal(dateOf(getMexicoHolidays(2027), 'Labour Day'), '2027-05-01')
  for (const year of YEARS) {
    assert.equal(dateOf(getMexicoHolidays(year), "New Year's Day"), `${year}-01-01`)
    assert.equal(dateOf(getMexicoHolidays(year), 'Christmas Day'), `${year}-12-25`)
  }
})

test('the sexennial handover appears only in a handover year', async () => {
  const { getMexicoHolidays } = await load
  assert.equal(dateOf(getMexicoHolidays(2024), 'Inauguration Day'), '2024-10-01')  // moved off 1 Dec
  assert.equal(dateOf(getMexicoHolidays(2030), 'Inauguration Day'), '2030-10-01')
  assert.equal(dateOf(getMexicoHolidays(2018), 'Inauguration Day'), '2018-12-01')  // the old date
  for (const year of [2025, 2026, 2027, 2028, 2029]) {
    assert.equal(dateOf(getMexicoHolidays(year), 'Inauguration Day'), undefined)
  }
})

test('federal election day lands every three years, on the first Sunday of June', async () => {
  const { getMexicoHolidays } = await load
  assert.equal(dateOf(getMexicoHolidays(2024), 'Election Day'), '2024-06-02')
  assert.equal(dateOf(getMexicoHolidays(2027), 'Election Day'), '2027-06-06')
  assert.equal(dateOf(getMexicoHolidays(2018), 'Election Day'), '2018-07-01')  // written-in exception
  for (const year of [2025, 2026, 2028, 2029]) {
    assert.equal(dateOf(getMexicoHolidays(year), 'Election Day'), undefined)
  }
})

test('Mexico is a subscribable calendar with its own colour', async () => {
  const { HOLIDAY_COUNTRIES, getMexicoHolidays } = await load
  const mx = HOLIDAY_COUNTRIES.find(c => c.code === 'mx')
  assert.ok(mx, 'Mexico missing from HOLIDAY_COUNTRIES')
  assert.equal(mx.label, 'Mexico')
  assert.equal(mx.fn, getMexicoHolidays)
  assert.equal(mx.colors.length, 3)
})

test('turning Mexico off leaves the days the US and Canada still want', async () => {
  const { strayHolidayEvents, getMexicoHolidays, getUSFederalHolidays, holidayCalendarIds } = await load
  const years = [2026, 2027]
  // Christmas Day and New Year's Day 2026 are shared with the US federal
  // calendar, so a Mexico sweep must not take them.
  const stored = years.flatMap(y => getMexicoHolidays(y).map(h => sysEvent(
    'holiday-' + h.date + '-' + h.title.replace(/\s+/g, '-').toLowerCase(), h.date)))
  const keep = holidayCalendarIds(getUSFederalHolidays, years)
  const swept = strayHolidayEvents(stored, getMexicoHolidays, years, keep).map(e => e.id)
  assert.ok(!swept.includes('holiday-2026-12-25-christmas-day'), 'swept a US-shared date')
  assert.ok(swept.includes('holiday-2026-09-16-independence-day'))
})

// ── cleaning up events stranded by a corrected date ───────────────────────
const sysEvent = (id, date) => ({ id, date, creatorId: 'system', title: 'x' })

test('strayHolidayEvents finds an event left at the old wrong date', async () => {
  const { strayHolidayEvents, getCanadaHolidays, holidayCalendarIds } = await load
  const years = [2026, 2027]
  const stranded = sysEvent('holiday-2026-12-25-boxing-day', '2026-12-25')
  const correct = sysEvent('holiday-2026-12-28-boxing-day', '2026-12-28')
  const keep = holidayCalendarIds(getCanadaHolidays, years)
  const stray = strayHolidayEvents([stranded, correct], getCanadaHolidays, years, keep)
  assert.deepEqual(stray.map(e => e.id), [stranded.id])
})

test('strayHolidayEvents leaves user events and other calendars alone', async () => {
  const { strayHolidayEvents, getCanadaHolidays, getUSFederalHolidays, holidayCalendarIds } = await load
  const years = [2026, 2027]
  const mine = { id: 'evt-1', date: '2026-12-25', creatorId: 'me', title: 'Boxing Day' }
  const usKept = sysEvent('holiday-2026-12-25-christmas-day', '2026-12-25')
  const outOfWindow = sysEvent('holiday-2024-12-25-boxing-day', '2024-12-25')
  const keep = holidayCalendarIds(getUSFederalHolidays, years)
  const stray = strayHolidayEvents([mine, usKept, outOfWindow], getCanadaHolidays, years, keep)
  assert.deepEqual(stray, [])
})

// ── launch-time repair of dates an older build got wrong (#150) ───────────
const YEARS_26 = [2026, 2027]
// What a pre-fix build stored for Canada: Boxing Day pulled back onto the 25th.
const WRONG_BOXING = { ...sysEvent('holiday-2026-12-25-boxing-day', '2026-12-25'), title: 'Boxing Day', reminder: 60 }
const RIGHT_XMAS = { ...sysEvent('holiday-2026-12-25-christmas-day', '2026-12-25'), title: 'Christmas Day' }

test('planHolidayRepair moves a holiday off the date an older build got wrong', async () => {
  const { planHolidayRepair } = await load
  const { deletes, puts } = planHolidayRepair([WRONG_BOXING, RIGHT_XMAS], ['ca'], YEARS_26, 123)
  assert.deepEqual(deletes.map(e => e.id), ['holiday-2026-12-25-boxing-day'])
  assert.equal(puts.length, 1)
  assert.equal(puts[0].id, 'holiday-2026-12-28-boxing-day')
  assert.equal(puts[0].date, '2026-12-28')
  assert.equal(puts[0].title, 'Boxing Day')
  assert.equal(puts[0].updatedAt, 123)
})

test('the moved event keeps the fields the user set on it', async () => {
  const { planHolidayRepair } = await load
  const { puts } = planHolidayRepair([WRONG_BOXING], ['ca'], YEARS_26, 0)
  assert.equal(puts[0].reminder, 60)
})

test('re-running the repair is a no-op once the dates line up', async () => {
  const { planHolidayRepair, getCanadaHolidays } = await load
  const stored = [2026, 2027].flatMap(y => getCanadaHolidays(y).map(h => ({
    id: 'holiday-' + h.date + '-' + h.title.replace(/\s+/g, '-').toLowerCase(),
    date: h.date, title: h.title, creatorId: 'system',
  })))
  const plan = planHolidayRepair(stored, ['ca'], YEARS_26, 0)
  assert.deepEqual(plan, { deletes: [], puts: [] })
})

test('the repair never resurrects a holiday the user deleted on purpose', async () => {
  const { planHolidayRepair, getCanadaHolidays } = await load
  // Everything correct except Canada Day, which the user removed by hand.
  const stored = [2026, 2027].flatMap(y => getCanadaHolidays(y)
    .filter(h => h.title !== 'Canada Day')
    .map(h => ({
      id: 'holiday-' + h.date + '-' + h.title.replace(/\s+/g, '-').toLowerCase(),
      date: h.date, title: h.title, creatorId: 'system',
    })))
  const plan = planHolidayRepair(stored, ['ca'], YEARS_26, 0)
  assert.deepEqual(plan, { deletes: [], puts: [] })
})

test('the repair drops the stray without duplicating an already-corrected date', async () => {
  const { planHolidayRepair } = await load
  const corrected = sysEvent('holiday-2026-12-28-boxing-day', '2026-12-28')
  const { deletes, puts } = planHolidayRepair([WRONG_BOXING, corrected], ['ca'], YEARS_26, 0)
  assert.deepEqual(deletes.map(e => e.id), ['holiday-2026-12-25-boxing-day'])
  assert.deepEqual(puts, [])
})

test('a shared holiday is moved once when two calendars are both active', async () => {
  const { planHolidayRepair } = await load
  // Canada and the UK both call it Boxing Day and both now put it on the 28th.
  const { deletes, puts } = planHolidayRepair([WRONG_BOXING], ['ca', 'uk'], YEARS_26, 0)
  assert.equal(deletes.length, 1)
  assert.equal(puts.length, 1)
})

test('the repair ignores calendars the user has not subscribed to', async () => {
  const { planHolidayRepair } = await load
  assert.deepEqual(planHolidayRepair([WRONG_BOXING], ['us'], YEARS_26, 0), { deletes: [], puts: [] })
  assert.deepEqual(planHolidayRepair([WRONG_BOXING], [], YEARS_26, 0), { deletes: [], puts: [] })
})

test('the repair leaves user-created events alone', async () => {
  const { planHolidayRepair } = await load
  const mine = { id: 'evt-1', date: '2026-12-25', creatorId: 'me', title: 'Boxing Day' }
  assert.deepEqual(planHolidayRepair([mine], ['ca'], YEARS_26, 0), { deletes: [], puts: [] })
})

test('the repair handles a US date corrected across the year boundary', async () => {
  const { planHolidayRepair } = await load
  // A pre-fix build wrote the impossible '2022-01-00'; the observed date is
  // 31 Dec 2021, so the replacement is filed under the prior year.
  const broken = { ...sysEvent("holiday-2022-01-00-new-year's-day", '2022-01-00'), title: "New Year's Day" }
  const { deletes, puts } = planHolidayRepair([broken], ['us'], [2022, 2023], 0)
  assert.deepEqual(deletes.map(e => e.id), ["holiday-2022-01-00-new-year's-day"])
  assert.equal(puts[0].date, '2021-12-31')
})

// -- expanded built-in countries (#195) --------------------------------------
test('#195: every built-in country produces valid unique dates and unique titles per year', async () => {
  const { HOLIDAY_COUNTRIES } = await load
  assert.ok(HOLIDAY_COUNTRIES.length >= 20, `expected >= 20 holiday entries, got ${HOLIDAY_COUNTRIES.length}`)
  const codes = HOLIDAY_COUNTRIES.map(c => c.code)
  assert.equal(new Set(codes).size, codes.length, 'duplicate country codes')
  for (const c of HOLIDAY_COUNTRIES) {
    for (const year of YEARS) {
      const hs = c.fn(year)
      assert.ok(hs.length >= 4, `${c.code} ${year} has too few holidays`)
      const dates = hs.map(h => h.date)
      const titles = hs.map(h => h.title)
      // Pakistan's Islamic holidays drift through the year and genuinely share a
      // day with a fixed holiday some years (Eid ul-Adha Day 2 on Youm-e-Takbeer
      // in 2026), so only Pakistan may repeat a date.
      if (c.code !== 'pk') assert.equal(new Set(dates).size, dates.length, `duplicate date in ${c.code} ${year}: ${dates}`)
      assert.equal(new Set(titles).size, titles.length, `duplicate title in ${c.code} ${year}: ${titles}`)
      for (const h of hs) {
        assert.match(h.date, /^\d{4}-\d{2}-\d{2}$/, `${c.code} ${h.title} ${year}: ${h.date}`)
        const d = parse(h.date)
        const back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        assert.equal(back, h.date, `${c.code} ${h.title} ${year} is not a real date`)
      }
    }
  }
})

test('#195: Australia and New Zealand follow their statutory substitute rules', async () => {
  const { getAustraliaHolidays, getNewZealandHolidays } = await load
  // Australia 2025: 26 Jan is Sun -> Mon 27 Jan; Anzac Day 25 Apr stays fixed even on Sat (2026)
  assert.equal(dateOf(getAustraliaHolidays(2025), 'Australia Day'), '2025-01-27')
  assert.equal(dateOf(getAustraliaHolidays(2026), 'Anzac Day'), '2026-04-25')
  assert.equal(dateOf(getAustraliaHolidays(2026), 'Boxing Day'), '2026-12-28')

  // New Zealand 2022: 1 Jan Sat -> Mon 3, 2 Jan Sun -> Tue 4; 2023: 1 Jan Sun -> Tue 3, 2 Jan Mon stays Mon 2
  assert.equal(dateOf(getNewZealandHolidays(2022), "New Year's Day"), '2022-01-03')
  assert.equal(dateOf(getNewZealandHolidays(2022), "Day after New Year's Day"), '2022-01-04')
  assert.equal(dateOf(getNewZealandHolidays(2023), "New Year's Day"), '2023-01-03')
  assert.equal(dateOf(getNewZealandHolidays(2023), "Day after New Year's Day"), '2023-01-02')
  // NZ 2026: ANZAC Day 25 Apr Sat -> Mon 27 Apr; King's Birthday 1st Mon Jun = 1 Jun
  assert.equal(dateOf(getNewZealandHolidays(2026), 'ANZAC Day'), '2026-04-27')
  assert.equal(dateOf(getNewZealandHolidays(2026), "King's Birthday"), '2026-06-01')
})

test('#195: European statutory rules (Germany, France, Ireland, Netherlands, Poland, Sweden)', async () => {
  const {
    getGermanyHolidays, getFranceHolidays, getIrelandHolidays,
    getNetherlandsHolidays, getPolandHolidays, getSwedenHolidays,
  } = await load
  // Germany 2026 (Easter 5 Apr): Ascension 14 May, Whit Monday 25 May, Unity Day 3 Oct
  const de26 = getGermanyHolidays(2026)
  assert.equal(dateOf(de26, 'Ascension Day'), '2026-05-14')
  assert.equal(dateOf(de26, 'Whit Monday'), '2026-05-25')
  assert.equal(dateOf(de26, 'German Unity Day'), '2026-10-03')

  // France 2026
  const fr26 = getFranceHolidays(2026)
  assert.equal(dateOf(fr26, 'Bastille Day'), '2026-07-14')
  assert.equal(dateOf(fr26, 'Victory in Europe Day'), '2026-05-08')

  // Ireland St. Brigid's Day: 1st Mon Feb normally, Friday 1 Feb when Feb 1 is Friday (2030)
  assert.equal(dateOf(getIrelandHolidays(2026), "St. Brigid's Day"), '2026-02-02')
  assert.equal(dateOf(getIrelandHolidays(2030), "St. Brigid's Day"), '2030-02-01')
  assert.equal(dateOf(getIrelandHolidays(2022), "St. Brigid's Day"), undefined)

  // Netherlands King's Day: 27 Apr Sun in 2025 -> Sat 26 Apr; 27 Apr Mon in 2026 stays 27 Apr
  assert.equal(dateOf(getNetherlandsHolidays(2025), "King's Day"), '2025-04-26')
  assert.equal(dateOf(getNetherlandsHolidays(2026), "King's Day"), '2026-04-27')

  // Poland Christmas Eve added starting 2025
  assert.equal(dateOf(getPolandHolidays(2024), 'Christmas Eve'), undefined)
  assert.equal(dateOf(getPolandHolidays(2025), 'Christmas Eve'), '2025-12-24')

  // Sweden Midsummer (Sat 20-26 Jun) and All Saints' (Sat 31 Oct-6 Nov)
  assert.equal(dateOf(getSwedenHolidays(2026), 'Midsummer Day'), '2026-06-20')
  assert.equal(dateOf(getSwedenHolidays(2026), "All Saints' Day"), '2026-10-31')
})

test('#195: Brazil and Japan statutory rules match published dates', async () => {
  const { getBrazilHolidays, getJapanHolidays } = await load
  // Brazil Black Awareness Day started 2024
  assert.equal(dateOf(getBrazilHolidays(2023), 'Black Awareness Day'), undefined)
  assert.equal(dateOf(getBrazilHolidays(2024), 'Black Awareness Day'), '2024-11-20')

  // Japan 2026: Vernal Equinox 20 Mar, Autumnal Equinox 23 Sep, Silver Week Citizens' Holiday 22 Sep,
  // Constitution Memorial Day (Sun 3 May) substitutes forward past 4 & 5 May to Wed 6 May
  const jp26 = getJapanHolidays(2026)
  assert.equal(dateOf(jp26, 'Vernal Equinox Day'), '2026-03-20')
  assert.equal(dateOf(jp26, 'Autumnal Equinox Day'), '2026-09-23')
  assert.equal(dateOf(jp26, "Citizens' Holiday"), '2026-09-22')
  assert.equal(dateOf(jp26, 'Constitution Memorial Day'), '2026-05-06')
  // Saturday holidays stay on Saturday in Japan (2026-03-20 is Fri, 2027-03-21 Sun -> Mon 22)
  assert.equal(dateOf(getJapanHolidays(2027), 'Vernal Equinox Day'), '2027-03-22')
})

test('Pakistan: fixed holidays plus approximate Islamic holidays', async () => {
  const { getPakistanHolidays, filterHolidayCountries } = await load
  const pk25 = getPakistanHolidays(2025)
  assert.equal(dateOf(pk25, 'Pakistan Day'), '2025-03-23')
  assert.equal(dateOf(pk25, 'Independence Day'), '2025-08-14')
  assert.equal(dateOf(pk25, 'Quaid-e-Azam Day'), '2025-12-25')
  // Matches Pakistan's announced dates for 2024 and 2025.
  assert.equal(dateOf(pk25, 'Eid ul-Fitr (approx.)'), '2025-03-31')
  assert.equal(dateOf(pk25, 'Eid ul-Adha (approx.)'), '2025-06-07')
  assert.equal(dateOf(pk25, 'Ashura (approx.)'), '2025-07-06')
  const pk24 = getPakistanHolidays(2024)
  assert.equal(dateOf(pk24, 'Eid ul-Fitr (approx.)'), '2024-04-10')
  assert.equal(dateOf(pk24, 'Eid ul-Adha (approx.)'), '2024-06-17')
  // Year rules: Youm-e-Takbeer from 2024, Iqbal Day dropped 2015-2021.
  assert.equal(dateOf(getPakistanHolidays(2023), 'Youm-e-Takbeer'), undefined)
  assert.equal(dateOf(pk24, 'Youm-e-Takbeer'), '2024-05-28')
  assert.equal(dateOf(getPakistanHolidays(2020), 'Iqbal Day'), undefined)
  assert.equal(dateOf(getPakistanHolidays(2022), 'Iqbal Day'), '2022-11-09')
  // Every Islamic holiday shows up at least once a year, inside that year.
  for (const year of YEARS) {
    const hs = getPakistanHolidays(year)
    for (const t of ['Ashura', 'Eid Milad-un-Nabi', 'Eid ul-Fitr', 'Eid ul-Adha']) {
      assert.ok(hs.some(h => h.title === t + ' (approx.)'), `${t} missing in ${year}`)
    }
    for (const h of hs) assert.ok(h.date.startsWith(year + '-'), `${h.title} ${h.date} outside ${year}`)
  }
  assert.deepEqual(filterHolidayCountries('pakistan').map(c => c.code), ['pk'])
})

test('#195: filterHolidayCountries matches label substrings and country codes', async () => {
  const { filterHolidayCountries, HOLIDAY_COUNTRIES } = await load
  assert.equal(filterHolidayCountries('').length, HOLIDAY_COUNTRIES.length)
  assert.deepEqual(filterHolidayCountries('japan').map(c => c.code), ['jp'])
  assert.deepEqual(filterHolidayCountries('ch').map(c => c.code), ['ch'])
  assert.deepEqual(filterHolidayCountries('de').map(c => c.code), ['de', 'se'])
  assert.deepEqual(filterHolidayCountries('united').map(c => c.code), ['uk', 'us'])
})

// ── The next year of a switched-on calendar (#278) ───────────────────────────
const yearOf = (H, code, year) => {
  const c = H.HOLIDAY_COUNTRIES.find(x => x.code === code)
  return c.fn(year).map(h => H.holidayEvent(c, h))
}

test('#278: the missing year is added once, for each calendar that is on', async () => {
  const H = await load
  const stored = [...yearOf(H, 'us', 2026), ...yearOf(H, 'us', 2027), ...yearOf(H, 'ca', 2027)]
  const added = H.planNewHolidayYears(stored, ['us', 'ca'], [2027, 2028])
  const want = new Set([...yearOf(H, 'us', 2028), ...yearOf(H, 'ca', 2028)].map(e => e.id))
  assert.deepEqual(new Set(added.map(e => e.id)), want)
  assert.equal(added.length, want.size)
  assert.ok(added.every(e => e.updatedAt === 1))
  assert.deepEqual(H.planNewHolidayYears([...stored, ...added], ['us', 'ca'], [2027, 2028]), [])
})

test('#278: two missing years are added when only last year is there', async () => {
  const H = await load
  const added = H.planNewHolidayYears(yearOf(H, 'de', 2026), ['de'], [2027, 2028])
  assert.equal(added.length, yearOf(H, 'de', 2027).length + yearOf(H, 'de', 2028).length)
})

test('#278: a year with a deleted holiday is left alone', async () => {
  const H = await load
  const stored = [...yearOf(H, 'uk', 2026), ...yearOf(H, 'uk', 2027).slice(1)]
  assert.deepEqual(H.planNewHolidayYears(stored, ['uk'], [2026, 2027]), [])
})

test('#278: a calendar switched off on a linked device does not come back', async () => {
  const H = await load
  // Canada's events are gone, the ones it shares with the US are still there.
  const stored = [...yearOf(H, 'us', 2026), ...yearOf(H, 'us', 2027)]
  assert.deepEqual(H.planNewHolidayYears(stored, ['ca'], [2027, 2028]), [])
  assert.deepEqual(H.planNewHolidayYears([], ['ca'], [2027, 2028]), [])
})

test('#278: every calendar has a holiday of its own to be recognised by', async () => {
  const H = await load
  for (const c of H.HOLIDAY_COUNTRIES) {
    for (let y = 2026; y < 2046; y++) {
      const added = H.planNewHolidayYears(yearOf(H, c.code, y), [c.code], [y + 1])
      assert.equal(added.length, c.fn(y + 1).length, c.code + ' ' + (y + 1))
    }
  }
})
