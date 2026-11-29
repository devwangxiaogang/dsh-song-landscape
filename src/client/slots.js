/* ------------------------------------------------------------------ *
 * 5. Defensive React Slot Occupants (Sidebar Seal/Brand & Settings Row)
 * ------------------------------------------------------------------ */

let activeBrandSchool = DEFAULT_SCHOOL
const brandListeners = new Set()

function useBrandSchool() {
  const [school, setSchool] = React.useState(activeBrandSchool)
  React.useEffect(() => {
    brandListeners.add(setSchool)
    setSchool(activeBrandSchool)
    return () => {
      brandListeners.delete(setSchool)
    }
  }, [])
  return school
}

function announceBrandSchool(schoolId) {
  activeBrandSchool = SCHOOLS[schoolId] ? schoolId : DEFAULT_SCHOOL
  for (const fn of brandListeners) {
    try {
      fn(activeBrandSchool)
    } catch {
      /* isolate failing subscriber */
    }
  }
}

/**
 * Guard slot render functions so an unexpected runtime error can never trigger
 * DSH's slot error boundary to silently purge the row or brand slot.
 */
function safeRender(fn) {
  try {
    return fn()
  } catch {
    return null
  }
}

/** Sidebar 24x24 mineral cinnabar seal with dynamic 2-char school inscription. */
function SealMark(props) {
  const schoolId = useBrandSchool()
  return safeRender(() => {
    const size = typeof props?.size === 'number' ? props.size : 24
    const info = SCHOOLS[schoolId] || SCHOOLS[DEFAULT_SCHOOL]
    const chars = info.sealChars || ['宋', '畫']
    const font = Math.max(9, Math.round(size * 0.4))
    return React.createElement(
      'div',
      {
        className: 'song-seal',
        style: { width: `${size}px`, height: `${size}px` },
        title: `${BRAND.han} · ${info.title}`,
        'aria-label': `${BRAND.han} ${info.seal}`,
      },
      React.createElement(
        'span',
        { className: 'song-seal__chars', style: { fontSize: `${font}px` } },
        React.createElement('span', null, chars[0]),
        React.createElement('span', null, chars[1]),
      ),
    )
  })
}

/** Sidebar brand title: 宋画清供 / SONG LANDSCAPE. */
function BrandName() {
  return safeRender(() =>
    React.createElement(
      'span',
      { className: 'song-brand' },
      React.createElement('span', { className: 'song-brand__han' }, BRAND.han),
      React.createElement('span', { className: 'song-brand__latin' }, BRAND.latin),
    ),
  )
}

/**
 * 480px overflow-safe `settings.general.item` component.
 *   Row 1: 宋画皮肤 [原皮肤 | 宋画] + 背景动效 toggle (+ conflict warning if any)
 *   Rows 2-4 collapse cleanly when 原皮肤 is selected:
 *   Row 2: 画卷流派 [青绿 | 巨碑 | 边角 | 雪景] + hover-intent prefetch
 *   Row 3: 天象气韵 [实况 | 晴 | 云 | 雨 | 雪] + wrapped live city input sub-line
 *   Row 4: 装裱与排版 [绫边] [题跋] [宋印] [宋体]
 */
function SongSettingsRow(props) {
  const skin = props && props.skin
  const [, force] = React.useState(0)
  React.useEffect(() => {
    if (!skin || typeof skin.subscribe !== 'function') return undefined
    return skin.subscribe(() => force((n) => n + 1))
  }, [skin])

  const state = skin ? skin.state() : null
  const currentCity = state && state.atmosphere ? state.atmosphere.city : ''
  const [draft, setDraft] = React.useState(currentCity)
  React.useEffect(() => {
    setDraft(currentCity)
  }, [currentCity])

  return safeRender(() => {
    if (!state) return null
    const isSong = state.mode === MODE_SONG
    const activeSchool = SCHOOLS[state.school] || SCHOOLS[DEFAULT_SCHOOL]
    const atmo = state.atmosphere
    const chrome = state.chrome
    const toneName = state.tone === TONE_DARK ? '靛墨夜山' : '古绢昼卷'

    const modeHint = isSong
      ? `${activeSchool.title} · ${toneName}`
      : 'DSH 默认外观 · 不使用宋画皮肤'

    const liveStatus =
      atmo.status === 'live'
        ? `${atmo.moodLabel} · ${atmo.place} · 刚更新`
        : atmo.status === 'stale'
          ? `${atmo.moodLabel} · ${atmo.place} · 缓存`
          : atmo.status === 'lite'
            ? '省流量模式 · 不联网'
            : atmo.status === 'error'
              ? '取不到天气 · 保持晴岚'
              : '正在取天气…'

    const atmoHint =
      atmo.mode === 'live' ? `实况 · ${liveStatus}` : MOOD_HINT[atmo.mood] || MOOD_HINT[MOOD_CLEAR]

    const modeOptions = [
      { id: MODE_DEFAULT, label: '原皮肤' },
      { id: MODE_SONG, label: '宋画' },
    ]

    const schoolOptions = SCHOOL_IDS.map((id) => SCHOOLS[id])

    const atmoOptions = [
      { id: 'live', label: '实况', pressed: atmo.mode === 'live', onSelect: () => skin.setAtmosphereMode('live') },
      ...MOOD_LIST.map((mood) => ({
        id: mood,
        label: MOOD_LABEL[mood],
        pressed: atmo.mode === 'manual' && atmo.mood === mood,
        onSelect: () => skin.setManualMood(mood),
      })),
    ]

    const chromeChips = [
      { key: 'mounting', label: '绫边', title: '宣和装裱双线绫边与天头锦线' },
      { key: 'colophon', label: '题跋', title: '右上角竖排题跋与朱文印' },
      { key: 'brandSeal', label: '宋印', title: '侧栏 24×24 宋式朱印与题签' },
      { key: 'bodySerif', label: '宋体', title: '正文宋刻衬线（关闭恢复默认无衬线）' },
    ]

    const onCityInput = (event) => {
      const next = event && event.target ? String(event.target.value) : ''
      setDraft(next)
    }
    const commitCity = () => {
      skin.setCity(String(draft || '').trim())
    }

    const children = []

    // Row 1: Master switch + motion toggle
    children.push(
      React.createElement(
        'div',
        { className: 'song-row', key: 'row-master', 'data-song-row': 'master' },
        React.createElement(
          'div',
          { className: 'song-row__text' },
          React.createElement('div', { className: 'song-row__title' }, '宋画皮肤'),
          React.createElement('div', { className: 'song-row__hint' }, modeHint),
        ),
        React.createElement(
          'div',
          { className: 'song-row__controls' },
          React.createElement(
            'div',
            { className: 'song-seg', role: 'group', 'aria-label': '宋画皮肤开关' },
            modeOptions.map((opt) =>
              React.createElement(
                'button',
                {
                  key: opt.id,
                  type: 'button',
                  className: 'song-seg__btn',
                  'data-song-mode': opt.id,
                  'aria-pressed': String(state.mode === opt.id),
                  onClick: () => skin.setMode(opt.id),
                },
                opt.label,
              ),
            ),
          ),
          React.createElement('button', {
            type: 'button',
            className: 'song-toggle',
            'data-song-motion-toggle': '1',
            title: state.motion ? '关闭背景动效' : '开启背景动效',
            'aria-label': '背景动效',
            'aria-pressed': String(state.motion),
            disabled: !isSong,
            onClick: () => skin.setMotion(!state.motion),
          }),
        ),
      ),
    )

    // Foreign skin coexistence warning (if detected)
    if (state.conflict && state.conflict.detected) {
      children.push(
        React.createElement(
          'div',
          { className: 'song-warn', key: 'row-conflict', role: 'status', 'data-song-conflict': '1' },
          `检测到已启用 ${state.conflict.other || '其他皮肤插件'}，请先将其切为「原皮肤」或卸载，以免样式叠加冲突。`,
        ),
      )
    }

    // Rows 2-4 collapse completely when 原皮肤 is active
    if (isSong) {
      // Row 2: Painting schools + hover-intent prefetch
      children.push(
        React.createElement(
          'div',
          { className: 'song-row song-row--sub', key: 'row-school', 'data-song-row': 'school' },
          React.createElement(
            'div',
            { className: 'song-row__text' },
            React.createElement('div', { className: 'song-row__title' }, '画卷流派'),
            React.createElement('div', { className: 'song-row__hint' }, activeSchool.hint),
          ),
          React.createElement(
            'div',
            { className: 'song-row__controls' },
            React.createElement(
              'div',
              { className: 'song-seg', role: 'group', 'aria-label': '画卷流派' },
              schoolOptions.map((opt) =>
                React.createElement(
                  'button',
                  {
                    key: opt.id,
                    type: 'button',
                    className: 'song-seg__btn',
                    'data-song-school-btn': opt.id,
                    'aria-pressed': String(state.school === opt.id),
                    title: `${opt.title} · ${opt.hint}`,
                    onMouseEnter: () => skin.prefetchSchool(opt.id),
                    onFocus: () => skin.prefetchSchool(opt.id),
                    onClick: () => skin.setSchool(opt.id),
                  },
                  opt.short,
                ),
              ),
            ),
          ),
        ),
      )

      // Row 3: Atmosphere 5-way selector
      children.push(
        React.createElement(
          'div',
          { className: 'song-row song-row--sub', key: 'row-atmosphere', 'data-song-row': 'atmosphere' },
          React.createElement(
            'div',
            { className: 'song-row__text' },
            React.createElement('div', { className: 'song-row__title' }, '天象气韵'),
            React.createElement('div', { className: 'song-row__hint' }, atmoHint),
          ),
          React.createElement(
            'div',
            { className: 'song-row__controls' },
            React.createElement(
              'div',
              { className: 'song-seg', role: 'group', 'aria-label': '天象气韵' },
              atmoOptions.map((opt) =>
                React.createElement(
                  'button',
                  {
                    key: opt.id,
                    type: 'button',
                    className: 'song-seg__btn',
                    'data-song-atmo-btn': opt.id,
                    'aria-pressed': String(opt.pressed),
                    onClick: opt.onSelect,
                  },
                  opt.label,
                ),
              ),
            ),
          ),
        ),
      )

      // Row 3 wrapped sub-line when 实况 is active (zero horizontal overflow at 480px)
      if (atmo.mode === 'live') {
        children.push(
          React.createElement(
            'div',
            { className: 'song-subline', key: 'row-live-city', 'data-song-row': 'live-city' },
            React.createElement('span', { className: 'song-status' }, liveStatus),
            React.createElement('input', {
              type: 'text',
              className: 'song-field',
              'data-song-city-input': '1',
              value: draft,
              placeholder: '城市（留空按时区）',
              'aria-label': '天气城市',
              spellCheck: false,
              onChange: onCityInput,
              onBlur: commitCity,
              onKeyDown: (event) => {
                if (event && event.key === 'Enter') {
                  if (typeof event.preventDefault === 'function') event.preventDefault()
                  commitCity()
                }
              },
            }),
          ),
        )
      }

      // Row 4: 4 compact mounting/chrome/typography chips
      children.push(
        React.createElement(
          'div',
          { className: 'song-row song-row--sub', key: 'row-chrome', 'data-song-row': 'chrome' },
          React.createElement(
            'div',
            { className: 'song-row__text' },
            React.createElement('div', { className: 'song-row__title' }, '装裱与排版'),
            React.createElement('div', { className: 'song-row__hint' }, '独立控制装裱、落款与正文宋体'),
          ),
          React.createElement(
            'div',
            { className: 'song-row__controls' },
            React.createElement(
              'div',
              { className: 'song-chips', role: 'group', 'aria-label': '装裱与排版' },
              chromeChips.map((chip) =>
                React.createElement(
                  'button',
                  {
                    key: chip.key,
                    type: 'button',
                    className: 'song-chip',
                    'data-song-chip': chip.key,
                    title: chip.title,
                    'aria-label': chip.title,
                    'aria-pressed': String(Boolean(chrome[chip.key])),
                    onClick: () => skin.setChrome(chip.key, !chrome[chip.key]),
                  },
                  chip.label,
                ),
              ),
            ),
          ),
        ),
      )
    }

    return React.createElement('div', { className: 'song-stack', 'data-song-settings': '1' }, children)
  })
}
