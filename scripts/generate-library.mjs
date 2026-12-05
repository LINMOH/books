/**
 * 生成书库数据：
 *  - 扫描 books/ 目录下的 epub（已解压的文件夹）与 pdf
 *  - 解析 epub 的 OPF 元数据（标题 / 作者 / 语言 / 简介）与封面
 *  - 使用 macOS 自带的 qlmanage + sips 为 pdf 生成封面缩略图
 *  - 输出 public/library.json 与 public/covers/*.jpg
 *
 * 产物体积很小（仅元数据 + 封面缩略图）；书籍原文不入站点产物：
 * 本地由 dev/preview 服务读取 books/，线上由 VITE_BOOKS_BASE 指向的地址（如 GitHub raw）直连。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { XMLParser } from 'fast-xml-parser'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BOOKS_DIR = path.join(ROOT, 'books')
const PUBLIC_DIR = path.join(ROOT, 'public')
const COVERS_DIR = path.join(PUBLIC_DIR, 'covers')

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'])

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

function hashId(str) {
  let h = 5381
  for (const ch of str) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0
  return 'b' + h.toString(36)
}

function cn2num(input) {
  const s = String(input).trim()
  if (/^\d+$/.test(s)) return parseInt(s, 10)
  const map = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  const normalized = s.replace(/^十/, '一十')
  let tmp = 0
  let num = 0
  for (const ch of normalized) {
    if (ch in map) num = map[ch]
    else if (ch === '十') { tmp += (num || 1) * 10; num = 0 }
    else if (ch === '百') { tmp += (num || 1) * 100; num = 0 }
    else if (ch === '千') { tmp += (num || 1) * 1000; num = 0 }
  }
  return tmp + num
}

function stripTags(html) {
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

function firstText(node) {
  if (node == null) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return firstText(node[0])
  if (typeof node === 'object') return firstText(node['#text'])
  return ''
}

function fmtSize(bytes) {
  if (!bytes) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++ }
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)}${units[i]}`
}

// ---------------------------------------------------------------------------
// 系列识别
// ---------------------------------------------------------------------------

// 顺序敏感：更具体的写在前面
const SERIES_TABLE = [
  { re: /^新约\s*某魔法的禁书目录/, name: '新约 魔法禁书目录', type: '轻小说' },
  { re: /^创约\s*某魔法的禁书目录/, name: '创约 魔法禁书目录', type: '轻小说' },
  { re: /^某魔法的禁书目录/, name: '魔法禁书目录', type: '轻小说' },
  { re: /^某科学的超电磁炮/, name: '某科学的超电磁炮', type: '轻小说' },
  { re: /^某暗部的少女共栖/, name: '某暗部的少女共栖', type: '轻小说' },
  { re: /^某自动贩卖机的存在证明/, name: '某自动贩卖机的存在证明', type: '轻小说' },
  { re: /^(Re[：:]?|RE)?\s*[从從]零[开開]始的?[異异]?世界生活/, name: 'Re:从零开始的异世界生活', type: '轻小说' },
  { re: /^魔女之旅/, name: '魔女之旅', type: '轻小说' },
  { re: /^樱花庄的宠物女[孩友]/, name: '樱花庄的宠物女孩', type: '轻小说' },
  { re: /^笨蛋[，,]?\s*测验[，,]?\s*召唤兽/, name: '笨蛋测验召唤兽', type: '轻小说' },
  { re: /^败[北犬]女[角主]?太多了?/, name: '败北女角太多了', type: '轻小说' },
  { re: /^弹珠汽水瓶里的千岁同学/, name: '弹珠汽水瓶里的千岁同学', type: '轻小说' },
  { re: /^(果然我的青春恋爱喜剧搞错了|我的青春恋爱物语果然有问题)/, name: '我的青春恋爱物语果然有问题', type: '轻小说' },
  { re: /^青春猪头少年/, name: '青春猪头少年', type: '轻小说' },
  { re: /^(冰菓|愚者的片尾|库特利亚芙卡的顺序|绕远路的雏偶|迟来的羽翼|两人距离的概算)/, name: '古典部系列', type: '轻小说' },
  { re: /^莉莉艾尔与祈祷之国/, name: '莉莉艾尔与祈祷之国', type: '轻小说' }
]

const LN_SERIES = new Set(SERIES_TABLE.map((s) => s.name))

const IDEAL_RE = /理想国|理想译丛|译丛|MIRROR|M译丛/

function cleanJunk(name) {
  return name
    .replace(/^\[[^\]]{0,16}\]\s*/, '')
    .replace(/^S\s*\d+\s*_\s*\d+\s*/i, '')
    .replace(/\s*z-library\S*/gi, '')
    .replace(/\s*1lib\S*/gi, '')
    .replace(/\s*z-lib\S*/gi, '')
    .replace(/\s*Pdg2Pic\s*/gi, ' ')
    .replace(/\s+etc\.?$/i, '')
    .replace(/X$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 去掉营销式的书名赘述 */
function tidyTitle(title) {
  return title
    .replace(/[【〔\[][^】〕\]]*[】〕\]]/g, '')
    .replace(/[（(][^）)]{14,}[）)]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s:：\-—、,，]+$/g, '')
    .trim()
}

/** 从剩余文本中解析卷号 / 特殊标记 */
function extractVolume(rest) {
  const s = rest.trim()
  if (!s) return { volume: null, label: null, order: 0 }

  // 第X卷 / 第X册
  const m = s.match(/第\s*([零〇一二三四五六七八九十百两]+|\d+)\s*[卷册集部]/)
  if (m) return { volume: cn2num(m[1]), label: `第${m[1]}卷`, order: 0 }

  // 特殊篇（SS / SP / 短篇 / BD ...）
  const sp = s.match(/^(SS|SP|EX|BD|特典|短篇集?|番外|特别篇|新)\s*(\d+)?/i)
  if (sp) {
    const num = sp[2] ? parseInt(sp[2], 10) : 0
    return { volume: null, label: sp[0].replace(/\s+/g, ''), order: 1000 + num }
  }

  // 结尾数字（取第一个数字，兼容 “10 1” 这类重复标记）
  const d = s.match(/(\d{1,3})/)
  if (d) return { volume: parseInt(d[1], 10), label: null, order: 0 }

  return { volume: null, label: null, order: 1000 }
}

/** 判断书名属于哪个系列，并解析卷号 */
function analyze(name) {
  const cleaned = cleanJunk(name)

  // 理想国译丛等丛书
  if (IDEAL_RE.test(cleaned)) {
    let title = cleaned
      .replace(/^M译丛套装\d*\s*/i, '')
      .replace(/^(理想国译丛|理想译丛|M译丛|理想国MIRROR系列)\s*\d*\s*/i, '')
      .replace(/理想国出品/g, '')
      .replace(/(理想国译丛|理想译丛|理想国|译丛)/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s:：\-—]+|[\s:：\-—]+$/g, '')
      .trim()
    const vMatch = cleaned.match(/^(?:理想国译丛|理想译丛)\s*(\d{1,3})/)
    return {
      series: '理想国译丛',
      type: '人文社科',
      title: tidyTitle(title || cleaned),
      volume: vMatch ? parseInt(vMatch[1], 10) : null,
      label: null,
      order: 0
    }
  }

  for (const entry of SERIES_TABLE) {
    if (entry.re.test(cleaned)) {
      const rest = cleaned.replace(entry.re, '').trim()
      const { volume, label, order } = extractVolume(rest)
      // 有卷号用「第X卷」；无卷号时保留副标题，避免整卷同名
      const tail = label || (volume ? `第${volume}卷` : volume == null ? tidyTitle(rest) : '')
      const title = [entry.name, tail].filter(Boolean).join(' ')
      return { series: entry.name, type: entry.type, title, volume, label, order }
    }
  }

  return { series: null, type: null, title: tidyTitle(cleaned), volume: null, label: null, order: 0 }
}

/** 依次尝试用文件名、再退回元数据标题识别系列 */
function analyzeBook(folderName, metaTitle) {
  const fromFile = analyze(folderName)
  if (fromFile.series) return fromFile
  if (metaTitle) {
    const fromMeta = analyze(metaTitle)
    if (fromMeta.series) return fromMeta
  }
  // 无系列：优先用元数据标题展示
  const display = tidyTitle(metaTitle || fromFile.title) || fromFile.title
  return { ...fromFile, title: display }
}

function classifyType(title, series, format) {
  if (series && LN_SERIES.has(series)) return '轻小说'
  const t = title
  if (/新海诚|你的名字|铃芽之旅/.test(t)) return '文学'
  if (/理想国|译丛/.test(t)) return '人文社科'
  if (/微积分|线性代数|Discrete Mathematics|Mathematics for Computer Science|具体数学|普林斯顿|数学/.test(t)) return '数学'
  if (/算法|程序设计|Programming|操作系统|Operating System|Linux|Python|JavaScript|HTML|CSS|Node|Shell|计算机|intel|sicp|SICP|C语言|C_Book|Expert C|Kernel|Systems|Fluent|Concepts/.test(t)) return '计算机'
  if (/Deep Work|Digital Minimalism|内向|內向|认知觉醒|非暴力沟通|亲密关系|爱的博弈|关系|模型思维|系统之美|论自由|批判性思维|乌合之众|梅奥|Let Them|Nervous Planet|沟通|资本|历史|秩序|帝国|世界|战争|拉丁|血管|文化|日本|艺术|重建|未来|信任|自由/.test(t)) return '人文社科'
  if (format === 'pdf') return '计算机'
  return '其他'
}

// ---------------------------------------------------------------------------
// epub 处理
// ---------------------------------------------------------------------------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  textNodeName: '#text',
  isArray: (name) => ['item', 'meta', 'title', 'creator', 'subject', 'language', 'identifier'].includes(name)
})

function readOpfPath(bookDir) {
  const container = path.join(bookDir, 'META-INF', 'container.xml')
  const xml = fs.readFileSync(container, 'utf8')
  const m = xml.match(/full-path="([^"]+)"/)
  if (!m) throw new Error('no rootfile in container.xml')
  return m[1]
}

function findCoverHref(opf, opfDirAbs) {
  const manifest = opf?.package?.manifest?.item || []
  const metas = opf?.package?.metadata?.meta || []

  // EPUB3: properties="cover-image"
  let item = manifest.find((i) => String(i['@_properties'] || '').includes('cover-image'))
  // EPUB2: <meta name="cover" content="id"
  if (!item) {
    const meta = metas.find((m) => m['@_name'] === 'cover')
    if (meta) item = manifest.find((i) => i['@_id'] === meta['@_content'])
  }
  // 回退：id 或 href 中含 cover 的图片
  if (!item) {
    item = manifest.find(
      (i) => String(i['@_media-type'] || '').startsWith('image/') && /cover/i.test(`${i['@_id']} ${i['@_href']}`)
    )
  }
  if (item && item['@_href']) {
    const abs = path.resolve(opfDirAbs, decodeURIComponent(item['@_href']))
    if (fs.existsSync(abs) && IMAGE_EXT.has(path.extname(abs).toLowerCase())) return abs
  }
  return null
}

function findCoverByScan(bookDir) {
  const candidates = []
  const walk = (dir, depth) => {
    if (depth > 2) return
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full, depth + 1)
      else if (IMAGE_EXT.has(path.extname(e.name).toLowerCase())) {
        let size = 0
        try { size = fs.statSync(full).size } catch {}
        candidates.push({ full, name: e.name, size })
      }
    }
  }
  walk(bookDir, 0)
  if (!candidates.length) return null
  const cover = candidates.find((c) => /^cover\b/i.test(c.name))
  if (cover) return cover.full
  // 回退：取最大的图片
  candidates.sort((a, b) => b.size - a.size)
  return candidates[0].full
}

function exportCover(src, dest) {
  try {
    execFileSync('sips', ['-s', 'format', 'jpeg', '-Z', '640', src, '--out', dest], { stdio: 'ignore' })
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return true
  } catch {}
  // sips 失败则原样复制
  try {
    fs.copyFileSync(src, dest)
    return true
  } catch {
    return false
  }
}

function collectFiles(dir, depth = 0) {
  if (depth > 4) return []
  let out = []
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out = out.concat(collectFiles(full, depth + 1))
    else out.push(full)
  }
  return out
}

function parseEpub(bookDir, folderName, id) {
  const opfRel = readOpfPath(bookDir)
  const opfAbs = path.join(bookDir, opfRel)
  const opfDirAbs = path.dirname(opfAbs)
  const opf = parser.parse(fs.readFileSync(opfAbs, 'utf8'))
  const meta = opf?.package?.metadata || {}

  const folderBase = folderName.replace(/\.epub$/i, '')
  const metaTitle = firstText(meta.title).trim()
  const rawTitle = metaTitle || folderBase
  const author = firstText(meta.creator).trim()
  const language = firstText(meta.language).trim()
  let description = stripTags(firstText(meta.description))
  if (description.length > 400) description = description.slice(0, 400) + '…'

  const info = analyzeBook(folderBase, metaTitle)
  const type = classifyType(info.title, info.series, 'epub')

  const coverSrc = findCoverHref(opf, opfDirAbs) || findCoverByScan(bookDir)
  let cover = null
  if (coverSrc) {
    const dest = path.join(COVERS_DIR, `${id}.jpg`)
    if (!fs.existsSync(dest) && exportCover(coverSrc, dest)) cover = `/covers/${id}.jpg`
    else if (fs.existsSync(dest)) cover = `/covers/${id}.jpg`
  }

  let size = 0
  for (const f of collectFiles(bookDir)) {
    try { size += fs.statSync(f).size } catch {}
  }

  return {
    id,
    format: 'epub',
    title: info.title || rawTitle,
    rawTitle,
    series: info.series,
    volume: info.volume,
    volumeLabel: info.label,
    order: info.order,
    author,
    language,
    type,
    description,
    cover,
    path: folderName,
    size,
    sizeText: fmtSize(size)
  }
}

// ---------------------------------------------------------------------------
// pdf 处理
// ---------------------------------------------------------------------------

function pdfCover(pdfPath, dest) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qlcov-'))
  try {
    execFileSync('qlmanage', ['-t', '-s', '640', '-o', tmp, pdfPath], { stdio: 'ignore' })
    const png = fs.readdirSync(tmp).find((n) => n.toLowerCase().endsWith('.png'))
    if (!png) return false
    execFileSync('sips', ['-s', 'format', 'jpeg', '-Z', '640', path.join(tmp, png), '--out', dest], { stdio: 'ignore' })
    return fs.existsSync(dest) && fs.statSync(dest).size > 0
  } catch {
    return false
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
  }
}

function parsePdf(filePath, fileName, id) {
  let base = fileName.replace(/\.pdf$/i, '')
  base = cleanJunk(base)
  let title = base
  let author = ''
  const parts = base.split(/\s+-\s+/)
  if (parts.length >= 2) {
    title = parts[0].trim()
    author = parts.slice(1).join(' - ').trim()
  }

  const info = analyze(title)
  const type = classifyType(info.title, info.series, 'pdf')

  const dest = path.join(COVERS_DIR, `${id}.jpg`)
  let cover = null
  if (!fs.existsSync(dest)) pdfCover(filePath, dest)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) cover = `/covers/${id}.jpg`

  let size = 0
  try { size = fs.statSync(filePath).size } catch {}

  return {
    id,
    format: 'pdf',
    title: info.title || title,
    rawTitle: title,
    series: info.series,
    volume: info.volume,
    volumeLabel: info.label,
    order: info.order,
    author,
    language: '',
    type,
    description: '',
    cover,
    path: fileName,
    size,
    sizeText: fmtSize(size)
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function main() {
  fs.mkdirSync(COVERS_DIR, { recursive: true })

  // books/ 存在时（本地开发、CI 检出仓库后）重新扫描生成；
  // 若缺失则跳过，沿用已提交的 public/library.json 与封面。
  if (!fs.existsSync(BOOKS_DIR)) {
    console.log('⚠ 未找到 books/ 目录，跳过扫描，沿用现有 public/library.json')
    return
  }

  const entries = fs
    .readdirSync(BOOKS_DIR, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'))

  const books = []
  const failed = []

  for (const e of entries) {
    const full = path.join(BOOKS_DIR, e.name)
    const id = hashId(e.name)
    try {
      if (e.isDirectory() && /\.epub$/i.test(e.name)) {
        books.push(parseEpub(full, e.name, id))
      } else if (e.isFile() && /\.pdf$/i.test(e.name)) {
        books.push(parsePdf(full, e.name, id))
      }
    } catch (err) {
      failed.push({ name: e.name, error: String(err && err.message ? err.message : err) })
    }
  }

  // 按系列分组，组内按卷号排序，再拼装为最终顺序（保证比较的一致性）
  const groups = new Map()
  const singles = []
  for (const b of books) {
    if (b.series) {
      if (!groups.has(b.series)) groups.set(b.series, [])
      groups.get(b.series).push(b)
    } else {
      singles.push(b)
    }
  }

  const volKey = (b) => (b.volume == null ? 900 + (b.order || 0) : b.volume)
  for (const list of groups.values()) {
    list.sort((a, b) => {
      const av = volKey(a)
      const bv = volKey(b)
      if (av !== bv) return av - bv
      return a.title.localeCompare(b.title, 'zh')
    })
  }

  const groupOrder = [...groups.values()].sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length
    return a[0].series.localeCompare(b[0].series, 'zh')
  })

  singles.sort((a, b) => a.title.localeCompare(b.title, 'zh'))

  const orderedBooks = [...groupOrder.flat(), ...singles]

  // 系列汇总
  const series = groupOrder.map((list) => {
    const first = list.find((b) => b.cover) || list[0]
    return { name: list[0].series, type: list[0].type, count: list.length, cover: first.cover }
  })

  const types = [...new Set(books.map((b) => b.type).filter(Boolean))]

  const output = {
    generatedAt: new Date().toISOString(),
    stats: { total: orderedBooks.length, types, seriesCount: series.length },
    series,
    books: orderedBooks
  }

  fs.writeFileSync(path.join(PUBLIC_DIR, 'library.json'), JSON.stringify(output, null, 0))
  // 供前端按需加载（可选）保留一份缩进版便于查看
  fs.writeFileSync(path.join(ROOT, 'library.debug.json'), JSON.stringify(output, null, 2))

  const withCover = books.filter((b) => b.cover).length
  console.log(`✔ 共 ${books.length} 本（epub ${books.filter((b) => b.format === 'epub').length} / pdf ${books.filter((b) => b.format === 'pdf').length}）`)
  console.log(`✔ 系列 ${series.length} 个，封面 ${withCover}/${books.length}`)
  if (failed.length) {
    console.log(`✘ 解析失败 ${failed.length} 本：`)
    for (const f of failed) console.log(`   - ${f.name}: ${f.error}`)
  }
}

main()
