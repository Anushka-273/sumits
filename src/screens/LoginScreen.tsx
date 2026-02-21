import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../utils/api";
import { COLORS } from "../constants/colors";
import SystemNavigationBar from "react-native-system-navigation-bar";


const LoginScreen = () => {
  const navigation = useNavigation<any>();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'android') {
      SystemNavigationBar.setNavigationColor('#FFFFFF', 'dark');
      SystemNavigationBar.setNavigationBarContrastEnforced(true);
    }
  }, []);

const handleRequestOTP = async () => {
  if (phone.length !== 10) {
    Alert.alert("Invalid Phone", "Enter valid 10-digit phone number");
    return;
  }

  try {
    setLoading(true);

    await api.post("/api/auth/request-otp", { phone });

    navigation.navigate("Otp", {
      phone,
      source: "login",
    });

  } catch (error: any) {
    if (error.response?.status === 404) {
      Alert.alert(
        "No Account Found",
        "Phone number not registered. Please create an account."
      );
    } else {
      Alert.alert(
        "Error",
        error.response?.data?.message || "OTP request failed"
      );
    }
  } finally {
    setLoading(false);
  }
};


  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <StatusBar backgroundColor={COLORS.primary} barStyle="light-content" />

      {/* Header Section */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>Welcome Back</Text>
          <Text style={styles.headerSubtitle}>Sign in to continue your conversations</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Form Container */}
        <View style={styles.formContainer}>
          <View style={styles.formCard}>
            

            <View style={styles.inputGroup}>
  <Text style={styles.inputLabel}>Phone Number</Text>
  <TextInput
    placeholder="Enter phone number"
    keyboardType="number-pad"
    maxLength={10}
    style={styles.input}
    value={phone}
    onChangeText={setPhone}
  />
</View>



            {/* Login Button */}
            <TouchableOpacity
  style={[styles.loginButton, loading && styles.loginButtonDisabled]}
  onPress={handleRequestOTP}
  disabled={loading}
>
  <Text style={styles.loginButtonText}>Send OTP</Text>
</TouchableOpacity>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>New to the platform?</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Sign Up Link */}
            <TouchableOpacity
  style={styles.signupButton}
  activeOpacity={0.7}
  onPress={() => {
    if (phone.length !== 10) {
      Alert.alert("Invalid Phone", "Enter valid 10-digit phone number");
      return;
    }
    navigation.navigate("Signup", { phone });
  }}
>
  <Text style={styles.signupButtonText}>Register</Text>
</TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background
  },

  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 80,
    paddingBottom: 50,
    paddingHorizontal: 24,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 15 },
    shadowOpacity: 0.3,
    shadowRadius: 25,
    elevation: 10,
  },

  headerContent: {
    alignItems: "flex-start",
  },

  headerTitle: {
    color: "#fff",
    fontSize: 36,
    fontWeight: "800",
    fontFamily: "System",
    letterSpacing: -1,
    marginBottom: 8,
  },

  headerSubtitle: {
    color: "rgba(255, 255, 255, 0.9)",
    fontSize: 16,
    fontWeight: "500",
    fontFamily: "System",
    lineHeight: 22,
  },

  scrollContent: {
    flexGrow: 1,
  },

  formContainer: {
    flex: 1,
    paddingHorizontal: 24,
    marginTop: -30,
  },

  formCard: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 32,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },

  inputGroup: {
    marginBottom: 24,
  },

  inputLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.textDark,
    marginBottom: 8,
    fontFamily: "System",
    letterSpacing: -0.2,
  },

  input: {
    borderWidth: 2,
    borderColor: "#f1f5f9",
    borderRadius: 16,
    padding: 18,
    fontSize: 16,
    fontWeight: "500",
    fontFamily: "System",
    backgroundColor: "#f8fafc",
    color: COLORS.textDark,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },

  loginButton: {
    backgroundColor: COLORS.primary,
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 15,
    elevation: 6,
    marginTop: 8,
    marginBottom: 32,
  },

  loginButtonDisabled: {
    opacity: 0.7,
  },

  loginButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "System",
    letterSpacing: 0.5,
  },

  divider: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 32,
  },

  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#e2e8f0",
  },

  dividerText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#64748b",
    fontFamily: "System",
    marginHorizontal: 16,
  },

  signupButton: {
    padding: 18,
    borderRadius: 16,
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#f1f5f9",
    backgroundColor: "#f8fafc",
  },

  signupButtonText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "700",
    fontFamily: "System",
    letterSpacing: 0.3,
  },
});

export default LoginScreen;