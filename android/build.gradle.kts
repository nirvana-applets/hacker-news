plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.gradle) apply false
    alias(libs.plugins.compose)
}

android {
    namespace = "applet.android"
    compileSdk = 37
    defaultConfig {
        applicationId = "app.moksha.a0c2ab77babcbf67947cc"
        versionName = "0.7.0"
        minSdk = 26
        targetSdk = 37
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    testBuildType = "fixture"
    buildTypes {
        create("fixture") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".fixture.dev"
            matchingFallbacks.add("release")
        }
        create("developer") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".dev"
            matchingFallbacks.add("release")
        }
    }
    buildFeatures { compose = true }
    sourceSets.getByName("main").java.srcDir("build/generated/moksha/java")
    sourceSets.getByName("main").assets.srcDir("build/generated/moksha/assets")
    sourceSets.getByName("main").assets.srcDir("build/generated/services")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
androidComponents.beforeVariants { it.enable = it.buildType in setOf("developer", "release", "fixture") }

dependencies {
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.test.runner)
    implementation("computer.nirvana.moksha:sdk-kotlin:0.8.0")
    implementation("computer.nirvana.moksha:diagnostics:0.8.0")
    runtimeOnly("computer.nirvana.moksha:provider-embedded:0.8.0")
    implementation(libs.androidx.activity)
    implementation(libs.compose.foundation)
}
