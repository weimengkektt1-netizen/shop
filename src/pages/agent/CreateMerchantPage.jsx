import { useAuth } from '../../contexts/AuthContext.jsx';
import CreateMerchantForm from '../../components/dashboard/CreateMerchantForm.jsx';

export default function CreateMerchantPage() {
  const { agentTeamInfo } = useAuth();
  return (
    <CreateMerchantForm
      isSuperAdmin={false}
      lockedTeam={agentTeamInfo}
      redirectTo="/agent/merchants"
    />
  );
}
