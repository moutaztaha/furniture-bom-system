// Ultra-simple dashboard - just the essentials
export default function Dashboard() {
  return (
    <div style={{padding: '20px', fontFamily: 'Arial'}}>
      <h1>Production Dashboard</h1>
      <div style={{display: 'flex', gap: '20px', marginBottom: '20px'}}>
        <div style={{border: '1px solid #ccc', padding: '15px', borderRadius: '5px'}}>
          <h3>Total Jobs: 15</h3>
          <p>8 active, 3 completed today</p>
        </div>
        <div style={{border: '1px solid #ccc', padding: '15px', borderRadius: '5px'}}>
          <h3>Efficiency: 87%</h3>
          <div style={{width: '100px', height: '10px', background: '#eee', borderRadius: '5px'}}>
            <div style={{width: '87%', height: '100%', background: '#4CAF50', borderRadius: '5px'}}></div>
          </div>
        </div>
        <div style={{border: '1px solid #ccc', padding: '15px', borderRadius: '5px'}}>
          <h3>Quality Rate: 94.9%</h3>
          <p>156 inspections</p>
        </div>
      </div>
      
      <div style={{display: 'flex', gap: '20px'}}>
        <div style={{border: '1px solid #ccc', padding: '15px', borderRadius: '5px', flex: 1}}>
          <h3>Production Stages</h3>
          <div>Cutting: 2/8 active</div>
          <div>Edge Banding: 3/4 active</div>
          <div>Assembly: 2/6 active</div>
          <div>Finishing: 1/3 active</div>
        </div>
        
        <div style={{border: '1px solid #ccc', padding: '15px', borderRadius: '5px', flex: 1}}>
          <h3>Quick Actions</h3>
          <button style={{margin: '5px', padding: '8px 16px', background: '#2196F3', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}>
            New Job
          </button>
          <button style={{margin: '5px', padding: '8px 16px', background: '#4CAF50', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}>
            View Hardware
          </button>
          <button style={{margin: '5px', padding: '8px 16px', background: '#FF9800', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}>
            Optimize Cutting
          </button>
        </div>
      </div>
    </div>
  );
}