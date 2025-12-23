pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FHE_DAO_Auditor is ZamaEthereumConfig {
    
    struct AuditData {
        string category;                    
        euint32 encryptedAmount;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address auditor;               
        uint256 timestamp;             
        uint32 decryptedAmount; 
        bool isVerified; 
    }
    

    mapping(string => AuditData) public auditData;
    
    string[] public auditIds;
    
    event AuditDataCreated(string indexed auditId, address indexed auditor);
    event DecryptionVerified(string indexed auditId, uint32 decryptedAmount);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAuditData(
        string calldata auditId,
        string calldata category,
        externalEuint32 encryptedAmount,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(auditData[auditId].category).length == 0, "Audit data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAmount, inputProof)), "Invalid encrypted input");
        
        auditData[auditId] = AuditData({
            category: category,
            encryptedAmount: FHE.fromExternal(encryptedAmount, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            auditor: msg.sender,
            timestamp: block.timestamp,
            decryptedAmount: 0,
            isVerified: false
        });
        
        FHE.allowThis(auditData[auditId].encryptedAmount);
        
        FHE.makePubliclyDecryptable(auditData[auditId].encryptedAmount);
        
        auditIds.push(auditId);
        
        emit AuditDataCreated(auditId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata auditId, 
        bytes memory abiEncodedClearAmount,
        bytes memory decryptionProof
    ) external {
        require(bytes(auditData[auditId].category).length > 0, "Audit data does not exist");
        require(!auditData[auditId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(auditData[auditId].encryptedAmount);
        
        FHE.checkSignatures(cts, abiEncodedClearAmount, decryptionProof);
        
        uint32 decodedAmount = abi.decode(abiEncodedClearAmount, (uint32));
        
        auditData[auditId].decryptedAmount = decodedAmount;
        auditData[auditId].isVerified = true;
        
        emit DecryptionVerified(auditId, decodedAmount);
    }
    
    function getEncryptedAmount(string calldata auditId) external view returns (euint32) {
        require(bytes(auditData[auditId].category).length > 0, "Audit data does not exist");
        return auditData[auditId].encryptedAmount;
    }
    
    function getAuditData(string calldata auditId) external view returns (
        string memory category,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address auditor,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedAmount
    ) {
        require(bytes(auditData[auditId].category).length > 0, "Audit data does not exist");
        AuditData storage data = auditData[auditId];
        
        return (
            data.category,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.auditor,
            data.timestamp,
            data.isVerified,
            data.decryptedAmount
        );
    }
    
    function getAllAuditIds() external view returns (string[] memory) {
        return auditIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}