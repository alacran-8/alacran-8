import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import config from './config.json' with { type: 'json' }

const kinds = {commits:'commit', prs:'pullRequest', issues:'issue', reviews:'pullRequestReview'}
const contributions = Object.entries(kinds).map(([key,kind])=>`
  ${key}: ${kind}ContributionsByRepository(maxRepositories:100) {
    repository { visibility isFork }
    contributions(first:100) {
      pageInfo { hasNextPage }
      nodes { occurredAt ${key==='commits' ? 'commitCount' : ''} }
    }
  }`).join('')
const activityQuery = `query Activity($login:String!, $from:DateTime!, $to:DateTime!) {
  user(login:$login) {
    contributionsCollection(from:$from,to:$to) {
      ${contributions}
      repositoryContributions(first:100) {
        pageInfo { hasNextPage }
        nodes { occurredAt repository { visibility isFork } }
      }
    }
  }
}`
const query = `query Profile($login:String!, $after:String) {
  user(login:$login) {
    followers { totalCount }
    repositories(first:100, after:$after, privacy: PUBLIC, isFork: false, ownerAffiliations:[OWNER]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        visibility isFork stargazerCount forkCount
      }
    }
  }
}`

const eligible = repo => repo?.visibility === 'PUBLIC' && repo.isFork === false
const iso = time => new Date(time).toISOString()
const day = 86400000

export async function collect(token, request = fetch, today = iso(Date.now()).slice(0,10)) {
  const stats = { repos:0, stars:0, forks:0, commits:0, prs:0, issues:0, followers:0 }
  async function run(query,variables) {
    const response = await request('https://api.github.com/graphql', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { login: config.username, ...variables } }),
      signal: AbortSignal.timeout(30000)
    })
    if (!response.ok) throw Error('GitHub HTTP ' + response.status)
    const { data, errors } = await response.json()
    if (errors?.length || !data?.user) throw Error('GraphQL sorgusu başarısız')
    return data.user
  }

  // Never use viewer-dependent calendar counts, even with a scoped token.
  const start = Date.parse(today) - 364*day
  const days = Array.from({length:365},(_,i)=>({date:iso(start+i*day).slice(0,10),count:0}))
  async function countRange(first,last) {
    const {contributionsCollection:c} = await run(activityQuery,{
      from:iso(start+first*day), to:iso(start+(last+1)*day-1)
    })
    const groups = Object.keys(kinds).flatMap(key=>c[key].map(group=>({...group,key})))
    const created = c.repositoryContributions
    // Split before accumulating so truncated pages never get counted twice.
    if (Object.keys(kinds).some(key=>c[key].length>=100) ||
        groups.some(g=>g.contributions.pageInfo.hasNextPage) || created.pageInfo.hasNextPage) {
      if (first===last) throw Error('Günlük katkı sınırı aşıldı')
      const mid = Math.floor((first+last)/2)
      await countRange(first,mid)
      await countRange(mid+1,last)
      return
    }
    function add(node,key) {
      const index = Math.floor((Date.parse(node.occurredAt)-start)/day)
      const n = key==='commits' ? node.commitCount : 1
      if (!Number.isSafeInteger(n) || n<0 || !days[index] || index<first || index>last)
        throw Error('Takvim geçersiz')
      days[index].count += n
      if (key && key!=='reviews') stats[key] += n
    }
    for (const {repository,contributions,key} of groups)
      if (eligible(repository)) for (const node of contributions.nodes) add(node,key)
    for (const node of created.nodes) if (eligible(node.repository)) add(node)
  }

  let after = null
  do {
    const {repositories,followers} = await run(query,{after})
    stats.followers = followers.totalCount
    for (const repo of repositories.nodes) {
      if (!eligible(repo)) continue
      stats.repos++
      stats.stars += repo.stargazerCount
      stats.forks += repo.forkCount
    }
    const {hasNextPage, endCursor} = repositories.pageInfo
    if (hasNextPage && (!endCursor || after === endCursor)) throw Error('Sayfalama hatası')
    after = hasNextPage ? endCursor : null
  } while (after)
  await countRange(0,364)
  return {stats, days}
}

async function main() {
  const token = process.env.GITHUB_TOKEN
  if (!token) return console.log('GITHUB_TOKEN yok. Veri dosyası korunuyor.')
  const result = await collect(token)
  const dir = new URL('./data/', import.meta.url)
  await mkdir(dir, {recursive:true})
  const tmp = new URL('github-' + process.pid + '.tmp', dir)
  try {
    await writeFile(tmp, JSON.stringify(result) + '\n')
    await rename(tmp, new URL('github.json', dir))
  } finally {
    await rm(tmp, {force:true})
  }
}

if (import.meta.main) main().catch(() => {
  console.error('GitHub verileri güncellenemedi. Önceki dosya korundu.')
  process.exitCode = 1
})
