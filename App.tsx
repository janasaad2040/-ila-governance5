
import React, { useState, useEffect } from 'react';
import { Trainer, TrainerStatus, EmailLog } from './types';
import { STATUS_COLORS } from './constants';
import { TrainerForm } from './components/TrainerForm';
import { VerificationPortal } from './components/VerificationPortal';
import { db, getSupabase } from './services/database';
import { getExecutiveInsights } from './services/geminiService';
import { notificationService } from './services/notificationService';
import { User } from '@supabase/supabase-js';

type AppMode = 'PUBLIC' | 'LOGIN' | 'ADMIN';
type AdminTab = 'REGISTRY' | 'LOGS' | 'COMMS';

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>('PUBLIC');
  const [user, setUser] = useState<User | null>(null);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('REGISTRY');
  const [editingTrainer, setEditingTrainer] = useState<Trainer | null>(null);
  const [systemLogs, setSystemLogs] = useState<{id: string, action: string, time: string, status: string}[]>([]);
  
  const [toast, setToast] = useState<{show: boolean, msg: string, type: 'SUCCESS' | 'ERROR'} | null>(null);
  const [executiveSummary, setExecutiveSummary] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const initApp = async () => {
      try {
        const currentUser = await db.getCurrentUser();
        if (currentUser) {
          setUser(currentUser);
          setMode('ADMIN');
        }
      } catch (e) {
        console.warn("Auth initialization warning", e);
      } finally {
        await loadData();
      }
    };
    
    initApp();
    
    const client = getSupabase();
    let authSubscription: any = null;
    
    if (client) {
      const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user ?? null);
        if (!session) setMode('PUBLIC'); else setMode('ADMIN');
      });
      authSubscription = subscription;
    }

    return () => {
      if (authSubscription) authSubscription.unsubscribe();
    };
  }, []);

  const showToast = (msg: string, type: 'SUCCESS' | 'ERROR') => {
    setToast({ show: true, msg, type });
    setTimeout(() => setToast(null), 5000);
  };

  const addSystemLog = (action: string, status: string = 'SUCCESS') => {
    const newLog = { id: Math.random().toString(36).substr(2, 9), action, time: new Date().toLocaleTimeString(), status };
    setSystemLogs(prev => [newLog, ...prev].slice(0, 20));
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [trainerData, logsData] = await Promise.all([
        db.getTrainers(),
        notificationService.getLogs()
      ]);
      setTrainers(trainerData || []);
      setEmailLogs(logsData || []);
      
      if (trainerData && trainerData.length > 0) {
        const insights = await getExecutiveInsights(trainerData);
        setExecutiveSummary(insights);
      }
    } catch (err: any) {
      console.error("Data Load Error:", err);
      addSystemLog("Registry Sync Offline", "WARNING");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddOrUpdate = async (data: Partial<Trainer>) => {
    setIsSyncing(true);
    try {
      let updatedList = trainers;
      if (editingTrainer?.id) {
        const updated = await db.updateTrainer(editingTrainer.id, data);
        updatedList = trainers.map(t => t.id === updated.id ? updated : t);
        setTrainers(updatedList);
        showToast("Record updated in cloud registry.", 'SUCCESS');
        addSystemLog(`Updated: ${data.fullName}`);
      } else {
        const created = await db.createTrainer(data as any);
        updatedList = [created, ...trainers];
        setTrainers(updatedList);
        showToast("New asset registered successfully.", 'SUCCESS');
        addSystemLog(`Created: ${data.fullName}`);
      }
      setShowForm(false);
      setEditingTrainer(null);
      getExecutiveInsights(updatedList).then(setExecutiveSummary);
    } catch (err: any) {
      showToast(err.message || "Cloud Sync Failure.", 'ERROR');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDelete = async (trainer: Trainer) => {
    if (!window.confirm(`Revoke credentials for ${trainer.fullName}?`)) return;
    setIsSyncing(true);
    try {
      await db.deleteTrainer(trainer.id);
      setTrainers(prev => prev.filter(t => t.id !== trainer.id));
      showToast("Asset purged from registry.", 'SUCCESS');
      addSystemLog(`Deleted: ${trainer.fullName}`);
    } catch (err: any) {
      showToast("Purge Failure", 'ERROR');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogin = async () => {
    if (!email || !password) return;
    setIsSyncing(true);
    setAuthError(null);
    try {
      await db.login(email, password);
    } catch (err: any) {
      setAuthError("Authentication failed. Check credentials.");
    } finally {
      setIsSyncing(false);
    }
  };

  if (isLoading) return <div className="min-h-screen flex items-center justify-center bg-[#050a14]"><div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>;

  if (mode === 'PUBLIC') {
    return (
      <div className="relative min-h-screen">
        <header className="absolute top-0 w-full p-8 flex justify-between items-center z-50">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white/10 backdrop-blur-xl text-white flex items-center justify-center rounded-xl font-black border border-white/20">ILA</div>
            <span className="font-bold text-white tracking-widest text-[10px] uppercase opacity-60">Portal</span>
          </div>
          <button onClick={() => setMode('LOGIN')} className="text-[10px] font-black uppercase text-white bg-blue-600 px-6 py-3 rounded-full hover:bg-blue-500 transition-all tracking-widest">Admin</button>
        </header>
        <VerificationPortal trainers={trainers} />
      </div>
    );
  }

  if (mode === 'LOGIN') {
    return (
      <div className="min-h-screen bg-[#050a14] flex items-center justify-center p-6 text-right">
        <div className="max-w-md w-full bg-[#112240] rounded-[3rem] p-12 border border-white/10 shadow-2xl">
          <button onClick={() => setMode('PUBLIC')} className="text-slate-500 text-[10px] mb-8 block font-black uppercase tracking-widest">← Back</button>
          <div className="text-center mb-8">
             <div className="w-16 h-16 bg-blue-600 text-white rounded-2xl flex items-center justify-center text-2xl font-black mx-auto mb-4">ILA</div>
             <h2 className="text-2xl font-black text-white italic">Governance Node</h2>
          </div>
          <div className="space-y-4">
            <input type="email" className="w-full bg-[#050a14] border border-white/10 p-4 rounded-2xl text-white text-right" placeholder="Institutional Email" value={email} onChange={e => setEmail(e.target.value)} />
            <input type="password" className="w-full bg-[#050a14] border border-white/10 p-4 rounded-2xl text-white text-right" placeholder="Access Key" value={password} onChange={e => setPassword(e.target.value)} onKeyPress={e => e.key === 'Enter' && handleLogin()} />
            {authError && <p className="text-red-400 text-[10px] font-black text-center">{authError}</p>}
            <button onClick={handleLogin} disabled={isSyncing} className="w-full bg-blue-600 text-white py-4 rounded-2xl font-black disabled:opacity-50">
              {isSyncing ? 'AUTHORIZING...' : 'LOGIN'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#050a14] text-white">
      {toast && <div className={`fixed bottom-8 right-8 z-[200] px-8 py-4 rounded-2xl font-black text-[10px] border shadow-2xl max-w-xs ${toast.type === 'SUCCESS' ? 'bg-emerald-600 border-emerald-400' : 'bg-red-600 border-red-400'}`}>{toast.msg}</div>}
      {isSyncing && (
        <div className="fixed inset-0 z-[250] bg-black/40 backdrop-blur-sm flex items-center justify-center">
           <div className="bg-[#112240] p-6 rounded-2xl border border-white/10 flex items-center gap-4">
              <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              <span className="text-[10px] font-black uppercase tracking-widest">Cloud Sync...</span>
           </div>
        </div>
      )}

      <aside className="w-64 bg-[#112240] border-l border-white/5 p-8 hidden lg:flex flex-col sticky top-0 h-screen">
        <div className="mb-12 flex items-center gap-3">
           <div className="w-10 h-10 bg-white text-[#050a14] rounded-xl flex items-center justify-center font-black text-lg">I</div>
           <h1 className="text-lg font-black italic">ILA-CLT</h1>
        </div>
        <nav className="flex-1 space-y-2">
          {['REGISTRY', 'COMMS', 'LOGS'].map(id => (
            <button key={id} onClick={() => setActiveAdminTab(id as AdminTab)} className={`w-full text-right px-6 py-4 rounded-xl font-black text-[10px] transition-all ${activeAdminTab === id ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}>
              {id === 'REGISTRY' ? 'Assets' : id === 'COMMS' ? 'Comms' : 'Security'}
            </button>
          ))}
        </nav>
        <button onClick={() => db.logout()} className="w-full bg-[#050a14] text-slate-600 py-4 rounded-xl font-black text-[10px] uppercase tracking-widest">Logout</button>
      </aside>

      <main className="flex-1 p-8 lg:p-12 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          {activeAdminTab === 'REGISTRY' && (
             <>
              <header className="flex justify-between items-center mb-10">
                <div className="text-right">
                  <h2 className="text-4xl font-black text-white italic uppercase tracking-tighter">Registry</h2>
                  <p className="text-slate-500 mt-2 font-black uppercase text-[8px] tracking-[0.4em]">Official Node</p>
                </div>
                {!showForm && (
                  <button onClick={() => { setShowForm(true); setEditingTrainer(null); }} className="bg-white text-[#050a14] px-8 py-3 rounded-full font-black text-[10px] uppercase tracking-widest">Add Asset</button>
                )}
              </header>

              {executiveSummary && !showForm && (
                <div className="mb-10 bg-blue-600/5 border border-blue-600/10 p-6 rounded-2xl flex items-start gap-6">
                   <div className="bg-blue-600 p-3 rounded-xl text-white font-black text-[8px] uppercase">AI</div>
                   <div className="text-right flex-1">
                      <p className="text-slate-300 font-medium leading-relaxed italic text-sm">{executiveSummary}</p>
                   </div>
                </div>
              )}

              {showForm ? (
                <TrainerForm initialData={editingTrainer || undefined} onSubmit={handleAddOrUpdate} onCancel={() => { setShowForm(false); setEditingTrainer(null); }} />
              ) : (
                <div className="bg-[#112240] rounded-3xl border border-white/5 overflow-hidden text-right">
                  <table className="w-full">
                    <thead className="bg-[#050a14]/50 text-[10px] font-black uppercase text-slate-500 border-b border-white/5">
                      <tr><th className="p-6">Asset</th><th className="p-6 text-center">Status</th><th className="p-6 text-left">Control</th></tr>
                    </thead>
                    <tbody>
                      {trainers.length > 0 ? trainers.map(t => (
                        <tr key={t.id} className="hover:bg-white/[0.02] border-b border-white/5 transition-all">
                          <td className="p-6 flex items-center gap-4 justify-start flex-row-reverse text-right">
                            <img src={t.photoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(t.fullName)}&size=128`} className="w-12 h-12 rounded-xl object-cover border border-white/10" />
                            <div><p className="font-black text-lg text-white">{t.fullName}</p><p className="text-[8px] text-slate-500 tracking-widest">{t.certificationId}</p></div>
                          </td>
                          <td className="p-6 text-center"><span className={`px-4 py-1 rounded-full text-[8px] font-black uppercase border ${STATUS_COLORS[t.status as any]}`}>{t.status}</span></td>
                          <td className="p-6 text-left">
                            <div className="flex gap-2">
                               <button onClick={() => { setEditingTrainer(t); setShowForm(true); }} className="p-2 text-blue-400 hover:bg-blue-600/20 rounded-lg"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg></button>
                               <button onClick={() => handleDelete(t)} className="p-2 text-red-400 hover:bg-red-600/20 rounded-lg"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                            </div>
                          </td>
                        </tr>
                      )) : (
                        <tr><td colSpan={3} className="p-12 text-center text-slate-600 font-bold uppercase tracking-widest text-[10px]">No assets connected to node</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
             </>
          )}

          {activeAdminTab === 'COMMS' && (
            <div className="max-w-2xl mx-auto space-y-8 text-right">
               <h2 className="text-3xl font-black italic">Comms Hub</h2>
               <div className="bg-[#112240] rounded-3xl p-8 border border-white/5 h-[500px] overflow-y-auto">
                  {emailLogs.map(log => (
                    <div key={log.id} className="bg-[#050a14]/50 p-4 rounded-xl border border-white/5 mb-3 flex justify-between items-center">
                       <div className="text-right"><p className="font-black text-white text-sm">{log.trainerName}</p><p className="text-[8px] text-slate-500 uppercase">{log.type}</p></div>
                       <span className={`px-3 py-0.5 rounded-full text-[8px] font-black border uppercase ${log.status === 'DELIVERED' ? 'text-emerald-400 border-emerald-500/20' : 'text-red-400'}`}>{log.status}</span>
                    </div>
                  ))}
               </div>
            </div>
          )}

          {activeAdminTab === 'LOGS' && (
            <div className="max-w-2xl mx-auto space-y-8 text-right">
               <h2 className="text-3xl font-black italic">Security Intel</h2>
               <div className="bg-[#112240] rounded-3xl border border-white/5 p-8 font-mono text-[10px] h-[500px] overflow-y-auto text-left" dir="ltr">
                  {systemLogs.map(log => (
                    <div key={log.id} className="flex justify-between items-center border-b border-white/5 pb-2 mb-2 opacity-70">
                      <span className={`${log.status === 'SUCCESS' ? 'text-emerald-500' : 'text-red-500'} font-bold`}>[{log.status}]</span>
                      <span className="text-slate-300 ml-2 flex-1">{log.action}</span>
                      <span className="text-slate-600">{log.time}</span>
                    </div>
                  ))}
               </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default App;
