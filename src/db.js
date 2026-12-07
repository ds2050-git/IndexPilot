const mysql=require("mysql2/promise")

const pool=mysql.createPool({
  host:process.env.DB_HOST||"localhost",
  user:process.env.DB_USER||"root",
  password:process.env.DB_PASSWORD||"root",
  database:process.env.DB_NAME||"indexpilot",
  allowPublicKeyRetrieval:true,
  connectionLimit:5
})

const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const pick=a=>a[Math.floor(Math.random()*a.length)]
const TOTAL=150000

async function init(){
  for(let i=0;i<60;i++){
    try{await pool.query("SELECT 1");break}
    catch(e){if(i===59)throw e;await sleep(2000)}
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS orders(
    id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    product_id INT NOT NULL,
    status VARCHAR(12) NOT NULL,
    region VARCHAR(8) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    created_at DATETIME NOT NULL
  )`)
  await pool.query(`CREATE TABLE IF NOT EXISTS runs(
    id INT AUTO_INCREMENT PRIMARY KEY,
    episodes INT NOT NULL,
    alpha DOUBLE NOT NULL,
    gamma DOUBLE NOT NULL,
    epsilon DOUBLE NOT NULL,
    status VARCHAR(10) NOT NULL,
    baseline_cost DOUBLE NULL,
    best_cost DOUBLE NULL,
    best_mask INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`)
  await pool.query(`CREATE TABLE IF NOT EXISTS episodes(
    id INT AUTO_INCREMENT PRIMARY KEY,
    run_id INT NOT NULL,
    episode_no INT NOT NULL,
    total_reward DOUBLE NOT NULL,
    final_cost DOUBLE NOT NULL,
    final_mask INT NOT NULL,
    INDEX ep_run(run_id,episode_no),
    FOREIGN KEY(run_id) REFERENCES runs(id) ON DELETE CASCADE
  )`)
  await pool.query("UPDATE runs SET status='failed' WHERE status='running'")
  const [[{c}]]=await pool.query("SELECT COUNT(*) c FROM orders")
  if(c<TOTAL){
    console.log("Seeding orders table, this takes a few seconds")
    await pool.query("TRUNCATE TABLE orders")
    const statuses=["new","paid","shipped","returned","cancelled"]
    const regions=["north","south","east","west"]
    const start=Date.UTC(2024,0,1)
    for(let b=0;b<TOTAL/5000;b++){
      const rows=[]
      for(let i=0;i<5000;i++){
        const d=new Date(start+Math.random()*730*864e5).toISOString().slice(0,19).replace("T"," ")
        rows.push([1+Math.floor(Math.random()*5000),1+Math.floor(Math.random()*1000),pick(statuses),pick(regions),(Math.random()*500).toFixed(2),d])
      }
      await pool.query("INSERT INTO orders(customer_id,product_id,status,region,amount,created_at) VALUES ?",[rows])
    }
    await pool.query("ANALYZE TABLE orders")
  }
}

module.exports={pool,init}
