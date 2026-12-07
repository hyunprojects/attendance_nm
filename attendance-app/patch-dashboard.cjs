// Run from your project folder:  node patch-dashboard.cjs
const fs = require('fs')
const file = 'src/pages/AdminDashboard.jsx'
const original = fs.readFileSync(file, 'utf8')
const eol = original.includes('\r\n') ? '\r\n' : '\n'
let code = original.replace(/\r\n/g, '\n')

if (code.includes('driver_contacts')) {
  console.log('Phone number code is already there (or partly added). Nothing changed.')
  process.exit(0)
}

function insert(anchor, text, where) {
  if (code.split(anchor).length !== 2) {
    console.error('Stopped, nothing changed. Expected exactly one: ' + anchor)
    process.exit(1)
  }
  code = code.replace(anchor, () => (where === 'before' ? text + anchor : anchor + text))
}

insert('const navigate = useNavigate()', `

  const [phones, setPhones] = useState({})

  useEffect(() => {
    supabase.from('driver_contacts').select('full_name, phone').then(({ data, error }) => {
      if (error) console.warn('contacts load failed:', error.message)
      else setPhones(Object.fromEntries(data.map((c) => [normalizeName(c.full_name), c.phone])))
    })
  }, [])

  const renderPhone = (name) => {
    const phone = phones[normalizeName(name)]
    return phone ? <a href={\`tel:\${phone}\`} style={{ fontSize: 12, color: 'var(--muted)' }}>📞 {phone}</a> : null
  }`)

insert('{log.auto_closed && (', '{renderPhone(log.driver_name)}\n            ', 'before')

insert("<h2 style={{ margin: 0, fontSize: '18px' }}>{drawerDriver}</h2>",
  '\n                  <div>{renderPhone(drawerDriver)}</div>')

fs.writeFileSync(file + '.backup', original)
fs.writeFileSync(file, code.replace(/\n/g, eol))
console.log('Done. Backup saved as ' + file + '.backup')
