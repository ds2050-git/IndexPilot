const express=require("express")
const path=require("path")
const db=require("./db")
const agent=require("./agent")

const app=express()
app.use(express.json())
app.use(express.static(path.join(__dirname,"../public")))

let busy=false
const wrap=f=>(req,res)=>f(req,res).catch(e=>{console.error(e);res.status(500).json({error:e.message})})
const clamp=(v,lo,hi,d)=>{v=Number(v);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d}

app.get("/api/config",(req,res)=>res.json({
  candidates:agent.CANDIDATES.map(c=>c.name+" on ("+c.cols+")"),
  workload:agent.WORKLOAD.map(w=>w.sql)
}))

app.post("/api/runs",wrap(async(req,res)=>{
  if(busy)return res.status(409).json({error:"A training run is already in progress"})
  const b=req.body||{}
  const p={
    episodes:Math.round(clamp(b.episodes,5,500,60)),
    alpha:clamp(b.alpha,0.01,1,0.3),
    gamma:clamp(b.gamma,0,1,0.9),
    epsilon:clamp(b.epsilon,0,1,0.8)
  }
  const [r]=await db.pool.query("INSERT INTO runs(episodes,alpha,gamma,epsilon,status) VALUES(?,?,?,?,'running')",[p.episodes,p.alpha,p.gamma,p.epsilon])
  busy=true
  agent.train(r.insertId,p)
    .catch(async e=>{console.error(e);await db.pool.query("UPDATE runs SET status='failed' WHERE id=?",[r.insertId])})
    .finally(()=>{busy=false})
  res.status(202).json({id:r.insertId})
}))

app.get("/api/runs",wrap(async(req,res)=>{
  const [rows]=await db.pool.query("SELECT * FROM runs ORDER BY id DESC LIMIT 20")
  res.json(rows)
}))

app.get("/api/runs/:id",wrap(async(req,res)=>{
  const [[run]]=await db.pool.query("SELECT * FROM runs WHERE id=?",[req.params.id])
  if(!run)return res.status(404).json({error:"Run not found"})
  const [episodes]=await db.pool.query("SELECT episode_no,total_reward,final_cost,final_mask FROM episodes WHERE run_id=? ORDER BY episode_no",[run.id])
  res.json({run,episodes})
}))

app.post("/api/runs/:id/benchmark",wrap(async(req,res)=>{
  if(busy)return res.status(409).json({error:"Wait for the current training run to finish"})
  const [[run]]=await db.pool.query("SELECT * FROM runs WHERE id=?",[req.params.id])
  if(!run||run.status!=="done")return res.status(400).json({error:"Run has not finished"})
  busy=true
  try{res.json(await agent.benchmark(run.best_mask))}
  finally{busy=false}
}))

const port=process.env.PORT||3000
db.init().then(()=>app.listen(port,()=>console.log("IndexPilot running on port "+port))).catch(e=>{console.error(e);process.exit(1)})
