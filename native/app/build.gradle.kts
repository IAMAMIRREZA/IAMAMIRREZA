import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val keystoreFile = rootProject.file("keystore.properties")
val keystoreProps = Properties()
val hasKeystore = keystoreFile.exists()
if (hasKeystore) {
    keystoreFile.inputStream().use { keystoreProps.load(it) }
}

android {
    namespace = "ir.local.messenger"
    compileSdk = 34

    defaultConfig {
        applicationId = "ir.local.messenger"
        minSdk = 21
        targetSdk = 34
        versionCode = 14102
        versionName = "14.1.2"
        resourceConfigurations += listOf("fa", "en")
    }

    signingConfigs {
        if (hasKeystore) {
            create("release") {
                val configuredStore = file(keystoreProps.getProperty("storeFile", "release.keystore"))
                storeFile = if (configuredStore.exists()) configuredStore else rootProject.file("release.keystore")
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        viewBinding = false
        buildConfig = true
    }

    splits {
        abi {
            isEnable = false
        }
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/*.kotlin_module",
                "DebugProbesKt.bin",
                "kotlin-tooling-metadata.json"
            )
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    /* v14.0.89: installs the baseline profile below on sideloaded APKs, so
       ART compiles the app ahead of time instead of interpreting it */
    implementation("androidx.profileinstaller:profileinstaller:1.3.1")
}
