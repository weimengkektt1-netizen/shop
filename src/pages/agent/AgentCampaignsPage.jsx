import { useAuth } from '../../contexts/AuthContext.jsx';
import CampaignManagementPanel from '../../components/dashboard/CampaignManagementPanel.jsx';

export default function AgentCampaignsPage() {
  const { agentTeamInfo } = useAuth();
  return <CampaignManagementPanel isSuperAdmin={false} agentTeamInfo={agentTeamInfo} />;
}
