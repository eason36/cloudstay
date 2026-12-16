import { openBookings } from './api.mjs'

function manage(db, command, reference) {
  if (command === 'list') {
    return db
      .prepare(
        `
      SELECT reference, house_id, check_in, check_out, total_nzd, status
      FROM bookings WHERE status = 'pending' ORDER BY check_in, created_at
    `,
      )
      .all()
  }
  if (command === 'show') {
    const booking = db.prepare('SELECT * FROM bookings WHERE reference = ?').get(reference)
    if (!booking) throw new Error('找不到此订单。')
    return booking
  }

  // Apply the transition and check its precondition in a single write.
  const update =
    command === 'confirm'
      ? "UPDATE bookings SET status = 'confirmed' WHERE reference = ? AND status = 'pending'"
      : "UPDATE bookings SET status = 'cancelled' WHERE reference = ? AND status IN ('pending', 'confirmed')"
  const changed = db.prepare(update + ' RETURNING reference, status').get(reference)
  if (!changed) throw new Error('订单不存在或当前状态不允许此操作。')
  return changed
}

const [command = 'list', reference, ...extra] = process.argv.slice(2)
const valid =
  command === 'list'
    ? reference === undefined
    : ['show', 'confirm', 'cancel'].includes(command) && /^CS-[0-9A-F]{12}$/.test(reference)

let db
try {
  if (!valid || extra.length)
    throw new Error('用法 node server/manage.mjs list | (show|confirm|cancel) CS-XXXXXXXXXXXX')
  if (process.env.CLOUDSTAY_DB === ':memory:') throw new Error('此命令需要服务器使用持久化数据库。')
  db = openBookings()
  console.log(JSON.stringify(manage(db, command, reference), null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  db?.close()
}
