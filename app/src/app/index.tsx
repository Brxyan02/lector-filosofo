import { StyleSheet, Text, View } from "react-native";

export default function Biblioteca() {
  return (
    <View style={estilos.contenedor}>
      <Text style={estilos.titulo}>Lector Filósofo</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  contenedor: { flex: 1, alignItems: "center", justifyContent: "center" },
  titulo: { fontSize: 24, fontWeight: "600" },
});
