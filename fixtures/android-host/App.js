// Runtime smoke screen for emulator/device checks. It calls the real native
// module and prints each outcome; it never sends anything to a server.
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { getGoogleIdToken, getMetaUserProof, getSpatialPlatform } from 'expo-spatial-auth';

async function outcome(call) {
  try {
    await call();
    return 'resolved';
  } catch (error) {
    return 'rejected: ' + (error instanceof Error ? error.message : String(error));
  }
}

export default function App() {
  const [rows, setRows] = useState([['platform', getSpatialPlatform()]]);

  useEffect(() => {
    let active = true;
    (async () => {
      const meta = await outcome(getMetaUserProof);
      const google = await outcome(() =>
        getGoogleIdToken('spatial-auth-fixture.apps.googleusercontent.com', 'fixture-nonce')
      );
      if (active) setRows((previous) => [...previous, ['metaProof', meta], ['googleIdToken', google]]);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <ScrollView contentContainerStyle={{ padding: 32, gap: 16 }}>
      {rows.map(([key, value]) => (
        <Text key={key} testID={key} style={{ fontSize: 18 }}>
          {key}: {value}
        </Text>
      ))}
    </ScrollView>
  );
}
