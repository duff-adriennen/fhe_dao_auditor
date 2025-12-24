import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AuditData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  category: string;
  anomalyScore: number;
}

interface AuditStats {
  totalReports: number;
  verifiedReports: number;
  averageAnomaly: number;
  highRiskCount: number;
  recentActivity: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [audits, setAudits] = useState<AuditData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingAudit, setCreatingAudit] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newAuditData, setNewAuditData] = useState({ name: "", encryptedValue: "", category: "", description: "", anomalyScore: 0 });
  const [selectedAudit, setSelectedAudit] = useState<AuditData | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setAudits([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const auditsList: AuditData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          auditsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            category: businessData.publicValue1 > 50 ? "High Risk" : "Normal",
            anomalyScore: Number(businessData.publicValue2) || 0
          });
        } catch (e) {
          console.error('Error loading audit data:', e);
        }
      }
      
      setAudits(auditsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setAudits([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create audits" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createAudit = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not ready" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingAudit(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating audit with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const auditValue = parseInt(newAuditData.encryptedValue) || 0;
      const businessId = `audit-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, auditValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newAuditData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        newAuditData.anomalyScore,
        0,
        newAuditData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setUserHistory(prev => [`Created audit: ${newAuditData.name}`, ...prev.slice(0, 9)]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Audit created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewAuditData({ name: "", encryptedValue: "", category: "", description: "", anomalyScore: 0 });
    } catch (e: any) {
      const errorMessage = e.message?.includes("rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingAudit(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not ready" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      setUserHistory(prev => [`Decrypted audit: ${businessId}`, ...prev.slice(0, 9)]);
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decryption verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const getAuditStats = (): AuditStats => {
    const totalReports = audits.length;
    const verifiedReports = audits.filter(a => a.isVerified).length;
    const averageAnomaly = audits.length > 0 
      ? audits.reduce((sum, a) => sum + a.anomalyScore, 0) / audits.length 
      : 0;
    const highRiskCount = audits.filter(a => a.anomalyScore > 50).length;
    const recentActivity = audits.filter(a => 
      Date.now()/1000 - a.timestamp < 60 * 60 * 24 * 7
    ).length;

    return {
      totalReports,
      verifiedReports,
      averageAnomaly,
      highRiskCount,
      recentActivity
    };
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (contract) {
        const available = await contract.isAvailable();
        if (available) {
          setTransactionStatus({ 
            visible: true, 
            status: "success", 
            message: "Contract is available" 
          });
          setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        }
      }
    } catch (e) {
      console.error("Availability check failed:", e);
    }
  };

  const renderStatsDashboard = () => {
    const stats = getAuditStats();
    
    return (
      <div className="stats-grid">
        <div className="stat-card metal-shine">
          <div className="stat-icon">📊</div>
          <div className="stat-content">
            <h3>Total Reports</h3>
            <div className="stat-value">{stats.totalReports}</div>
            <div className="stat-trend">+{stats.recentActivity} this week</div>
          </div>
        </div>
        
        <div className="stat-card metal-shine">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <h3>Verified</h3>
            <div className="stat-value">{stats.verifiedReports}</div>
            <div className="stat-trend">FHE Verified</div>
          </div>
        </div>
        
        <div className="stat-card metal-shine">
          <div className="stat-icon">⚠️</div>
          <div className="stat-content">
            <h3>High Risk</h3>
            <div className="stat-value">{stats.highRiskCount}</div>
            <div className="stat-trend">Requires Attention</div>
          </div>
        </div>
        
        <div className="stat-card metal-shine">
          <div className="stat-icon">📈</div>
          <div className="stat-content">
            <h3>Avg Anomaly</h3>
            <div className="stat-value">{stats.averageAnomaly.toFixed(1)}%</div>
            <div className="stat-trend">Encrypted Analysis</div>
          </div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const categories = ["Infra", "Ops", "Marketing", "Dev", "Legal"];
    const values = [65, 45, 80, 30, 90];
    
    return (
      <div className="chart-container">
        <h3>Risk Distribution</h3>
        <div className="chart-bars">
          {values.map((value, index) => (
            <div key={index} className="chart-bar-container">
              <div className="chart-bar-label">{categories[index]}</div>
              <div className="chart-bar">
                <div 
                  className="chart-bar-fill metal-gradient"
                  style={{ height: `${value}%` }}
                  data-value={value}
                ></div>
              </div>
              <div className="chart-bar-value">{value}%</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const filteredAudits = audits.filter(audit => {
    const matchesSearch = audit.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         audit.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter === "all" || audit.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner metal-spin"></div>
      <p>Loading encrypted audits...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="animated-background"></div>
      
      <header className="app-header">
        <div className="logo-container">
          <div className="logo-icon">🔐</div>
          <h1 className="logo-text">FHE DAO Auditor</h1>
          <div className="logo-subtitle">Private Financial Auditing</div>
        </div>
        
        <div className="header-actions">
          <div className="search-box">
            <input
              type="text"
              placeholder="Search audits..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <select 
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="category-filter"
            >
              <option value="all">All Categories</option>
              <option value="High Risk">High Risk</option>
              <option value="Normal">Normal</option>
            </select>
          </div>
          
          <button 
            onClick={handleCreateClick} 
            className={`create-btn metal-button ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Audit
          </button>
          
          <button 
            onClick={checkAvailability}
            className="check-btn metal-button"
          >
            Check Status
          </button>
          
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="dashboard-layout">
        <div className="dashboard-left">
          {renderStatsDashboard()}
          
          <div className="chart-section metal-panel">
            {renderChart()}
          </div>
          
          <div className="history-section metal-panel">
            <h3>User History</h3>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <p className="empty-history">No recent activity</p>
              ) : (
                userHistory.map((item, index) => (
                  <div key={index} className="history-item metal-shine">
                    {item}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        
        <div className="dashboard-right">
          <div className="audits-header">
            <h2>Audit Reports</h2>
            <button 
              onClick={loadData} 
              className="refresh-btn metal-button" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          
          <div className="audits-list">
            {filteredAudits.length === 0 ? (
              <div className="no-audits metal-panel">
                <div className="empty-icon">📁</div>
                <p>No audit reports found</p>
                <button 
                  className={`create-btn metal-button ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  Create First Audit
                </button>
              </div>
            ) : filteredAudits.map((audit) => (
              <div 
                className={`audit-item metal-card ${audit.isVerified ? "verified" : ""} ${audit.anomalyScore > 50 ? "high-risk" : ""}`} 
                key={audit.id}
                onClick={() => setSelectedAudit(audit)}
              >
                <div className="audit-header">
                  <div className="audit-title">{audit.name}</div>
                  <div className={`audit-category ${audit.anomalyScore > 50 ? "risk-high" : "risk-normal"}`}>
                    {audit.category}
                  </div>
                </div>
                
                <div className="audit-description">{audit.description}</div>
                
                <div className="audit-meta">
                  <div className="meta-item">
                    <span className="meta-label">Creator:</span>
                    <span className="meta-value">{audit.creator.substring(0, 6)}...{audit.creator.substring(38)}</span>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">Date:</span>
                    <span className="meta-value">{new Date(audit.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">Anomaly:</span>
                    <span className="meta-value">{audit.anomalyScore}%</span>
                  </div>
                </div>
                
                <div className="audit-actions">
                  <div className="audit-status">
                    {audit.isVerified ? (
                      <span className="status-verified">✅ Verified</span>
                    ) : (
                      <span className="status-pending">🔒 Encrypted</span>
                    )}
                  </div>
                  <button 
                    className={`decrypt-btn metal-button ${audit.isVerified ? 'verified' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecryptClick(audit.id);
                    }}
                    disabled={!isConnected || !isInitialized || audit.isVerified}
                  >
                    {audit.isVerified ? "Verified" : "Decrypt"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal metal-modal">
            <div className="modal-header">
              <h2>Create Audit Report</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice metal-shine">
                <strong>FHE 🔐 Encryption</strong>
                <p>Financial data encrypted with Zama FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Report Name *</label>
                <input 
                  type="text" 
                  value={newAuditData.name} 
                  onChange={(e) => setNewAuditData({...newAuditData, name: e.target.value})} 
                  placeholder="Enter report name..." 
                  className="metal-input"
                />
              </div>
              
              <div className="form-group">
                <label>Encrypted Amount (Integer) *</label>
                <input 
                  type="number" 
                  value={newAuditData.encryptedValue} 
                  onChange={(e) => setNewAuditData({...newAuditData, encryptedValue: e.target.value})} 
                  placeholder="Enter amount..." 
                  className="metal-input"
                  min="0"
                />
                <div className="data-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Anomaly Score (0-100) *</label>
                <input 
                  type="number" 
                  min="0" 
                  max="100" 
                  value={newAuditData.anomalyScore} 
                  onChange={(e) => setNewAuditData({...newAuditData, anomalyScore: parseInt(e.target.value) || 0})} 
                  placeholder="Enter anomaly score..." 
                  className="metal-input"
                />
                <div className="data-label">Public Data</div>
              </div>
              
              <div className="form-group">
                <label>Description *</label>
                <textarea 
                  value={newAuditData.description} 
                  onChange={(e) => setNewAuditData({...newAuditData, description: e.target.value})} 
                  placeholder="Enter description..." 
                  className="metal-textarea"
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn metal-button">Cancel</button>
              <button 
                onClick={createAudit} 
                disabled={creatingAudit || isEncrypting || !newAuditData.name || !newAuditData.encryptedValue} 
                className="submit-btn metal-button"
              >
                {creatingAudit || isEncrypting ? "Encrypting..." : "Create Report"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedAudit && (
        <div className="modal-overlay">
          <div className="detail-modal metal-modal">
            <div className="modal-header">
              <h2>Audit Details</h2>
              <button onClick={() => setSelectedAudit(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="audit-info-grid">
                <div className="info-item">
                  <span>Report Name:</span>
                  <strong>{selectedAudit.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedAudit.creator.substring(0, 6)}...{selectedAudit.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Date:</span>
                  <strong>{new Date(selectedAudit.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="info-item">
                  <span>Category:</span>
                  <strong className={selectedAudit.anomalyScore > 50 ? "risk-high" : "risk-normal"}>
                    {selectedAudit.category}
                  </strong>
                </div>
                <div className="info-item">
                  <span>Anomaly Score:</span>
                  <strong>{selectedAudit.anomalyScore}%</strong>
                </div>
                <div className="info-item">
                  <span>Status:</span>
                  <strong className={selectedAudit.isVerified ? "status-verified" : "status-pending"}>
                    {selectedAudit.isVerified ? "Verified" : "Encrypted"}
                  </strong>
                </div>
              </div>
              
              <div className="description-section">
                <h3>Description</h3>
                <p>{selectedAudit.description}</p>
              </div>
              
              <div className="data-section">
                <h3>FHE Encrypted Data</h3>
                <div className="data-display metal-panel">
                  <div className="data-row">
                    <span>Encrypted Amount:</span>
                    <span className="encrypted-value">🔐 ENCRYPTED</span>
                    <button 
                      className={`decrypt-btn metal-button ${selectedAudit.isVerified ? 'verified' : ''}`}
                      onClick={() => handleDecryptClick(selectedAudit.id)}
                      disabled={!isConnected || !isInitialized || selectedAudit.isVerified}
                    >
                      {selectedAudit.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                    </button>
                  </div>
                  {selectedAudit.isVerified && (
                    <div className="data-row decrypted">
                      <span>Decrypted Amount:</span>
                      <strong>{selectedAudit.decryptedValue}</strong>
                      <span className="verified-badge">On-chain Verified</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedAudit(null)} className="close-btn metal-button">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="notification">
          <div className={`notification-content metal-shine ${transactionStatus.status}`}>
            <div className="notification-icon">
              {transactionStatus.status === "pending" && <div className="fhe-spinner metal-spin"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="notification-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;