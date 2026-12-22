import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { ProveedorAplicacion } from "@/estado/aplicacion";
import { usarTema } from "@/ui";

function Navegacion() {
  const { tema, colores } = usarTema();
  return (
    <>
      <StatusBar style={tema === "oscuro" ? "light" : "dark"} />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: colores.superficie },
        headerTintColor: colores.texto,
        headerBackTitle: "Volver",
        contentStyle: { backgroundColor: colores.fondo },
      }}>
        <Stack.Screen name="index" options={{ title: "Biblioteca" }} />
        <Stack.Screen name="anadir" options={{ title: "Añadir libro" }} />
        <Stack.Screen name="revisar/[libroId]" options={{ title: "Revisar texto" }} />
        <Stack.Screen name="reproductor/[libroId]" options={{ title: "Reproductor" }} />
        <Stack.Screen name="ajustes" options={{ title: "Ajustes" }} />
      </Stack>
    </>
  );
}

export default function Layout() {
  return <ProveedorAplicacion><Navegacion /></ProveedorAplicacion>;
}
