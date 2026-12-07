const {pool}=require("./db")

const CANDIDATES=[
  {name:"ix_customer",cols:"customer_id"},
  {name:"ix_product_created",cols:"product_id,created_at"},
  {name:"ix_status_created",cols:"status,created_at"},
  {name:"ix_region_status",cols:"region,status"},
  {name:"ix_created",cols:"created_at"},
  {name:"ix_amount",cols:"amount"},
  {name:"ix_status",cols:"status"}
]

const WORKLOAD=[
  {sql:"SELECT * FROM orders WHERE customer_id=4821"},
  {sql:"SELECT * FROM orders WHERE product_id=377 ORDER BY created_at DESC LIMIT 20"},
  {sql:"SELECT COUNT(*) FROM orders WHERE status='shipped' AND created_at>'2025-06-01'"},
  {sql:"SELECT SUM(amount) FROM orders WHERE region='west' AND status='paid'"},
  {sql:"SELECT * FROM orders WHERE created_at BETWEEN '2025-03-01' AND '2025-03-03'"}
]

const N=CANDIDATES.length
const ACTIONS=N+1
const STEPS=6
const PENALTY=0.01
const cache=new Map()
let current=0

const popcount=m=>{let c=0;while(m){c+=m&1;m>>=1}return c}

async function existing(){
  const [rows]=await pool.query("SELECT DISTINCT INDEX_NAME AS n FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='orders'")
  const names=new Set(rows.map(r=>r.n))
  let m=0
  CANDIDATES.forEach((c,i)=>{if(names.has(c.name))m|=1<<i})
  return m
}

async function apply(mask){
  for(let i=0;i<N;i++){
    const want=(mask>>i)&1
    const has=(current>>i)&1
    if(want&&!has)await pool.query("CREATE INDEX "+CANDIDATES[i].name+" ON orders("+CANDIDATES[i].cols+")")
    if(!want&&has)await pool.query("DROP INDEX "+CANDIDATES[i].name+" ON orders")
  }
  current=mask
}

async function planCost(sql){
  const [rows]=await pool.query("EXPLAIN FORMAT=JSON "+sql)
  const raw=rows[0].EXPLAIN
  const j=typeof raw==="string"?JSON.parse(raw):raw
  return Number(j.query_block.cost_info.query_cost)
}

async function workloadCost(mask){
  if(cache.has(mask))return cache.get(mask)
  await apply(mask)
  let t=0
  for(const w of WORKLOAD)t+=await planCost(w.sql)
  cache.set(mask,t)
  return t
}

function argmax(row){
  const mx=Math.max(...row)
  const ids=[]
  row.forEach((v,i)=>{if(v===mx)ids.push(i)})
  return ids[Math.floor(Math.random()*ids.length)]
}

async function train(id,p){
  current=await existing()
  cache.clear()
  const base=await workloadCost(0)
  const score=async m=>(await workloadCost(m))/base+PENALTY*popcount(m)
  const Q=new Map()
  const q=m=>{if(!Q.has(m))Q.set(m,new Array(ACTIONS).fill(0));return Q.get(m)}
  for(let e=1;e<=p.episodes;e++){
    const eps=Math.max(0.05,p.epsilon*(1-e/p.episodes))
    let m=0
    let total=0
    for(let s=0;s<STEPS;s++){
      const row=q(m)
      const a=Math.random()<eps?Math.floor(Math.random()*ACTIONS):argmax(row)
      const n=a===N?m:m^(1<<a)
      const r=(await score(m))-(await score(n))
      row[a]+=p.alpha*(r+p.gamma*Math.max(...q(n))-row[a])
      total+=r
      m=n
    }
    await pool.query("INSERT INTO episodes(run_id,episode_no,total_reward,final_cost,final_mask) VALUES(?,?,?,?,?)",[id,e,total,await workloadCost(m),m])
  }
  let best=0
  let bestScore=Infinity
  for(const [m,c] of cache){
    const sc=c/base+PENALTY*popcount(m)
    if(sc<bestScore){bestScore=sc;best=m}
  }
  await pool.query("UPDATE runs SET status='done',baseline_cost=?,best_cost=?,best_mask=? WHERE id=?",[base,cache.get(best),best,id])
}

async function timeWorkload(){
  const out=[]
  for(const w of WORKLOAD){
    const t=[]
    for(let i=0;i<5;i++){
      const s=process.hrtime.bigint()
      await pool.query(w.sql)
      t.push(Number(process.hrtime.bigint()-s)/1e6)
    }
    t.sort((a,b)=>a-b)
    out.push(Math.round(t[2]*100)/100)
  }
  return out
}

async function benchmark(mask){
  current=await existing()
  await apply(0)
  const before=await timeWorkload()
  await apply(mask)
  const after=await timeWorkload()
  return{before,after}
}

module.exports={CANDIDATES,WORKLOAD,train,benchmark}
