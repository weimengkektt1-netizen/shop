import { useEffect, useState } from 'react';
import { fetchAllAgentTeams } from '../../services/adminService.js';
import CreateMerchantForm from '../../components/dashboard/CreateMerchantForm.jsx';

export default function AdminCreateMerchantPage() {
  const [teams, setTeams] = useState([]);

  useEffect(() => {
    fetchAllAgentTeams().then(setTeams).catch(() => {});
  }, []);

  return (
    <CreateMerchantForm
      isSuperAdmin={true}
      agentTeams={teams}
      redirectTo="/admin/merchants"
    />
  );
}
